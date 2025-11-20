import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from './types/jsonrpc'

/**
 * MCP Streamable HTTP 클라이언트
 *
 * Streamable HTTP 특징:
 * - 양방향 스트리밍: 요청과 응답 모두 스트리밍 가능
 * - Chunked Transfer Encoding: 대용량 데이터 효율적 전송
 * - 알림 지원: 서버가 자발적으로 메시지를 푸시할 수 있음
 */

export class McpStreamableHttpClient {
    private endpoint: string
    private notificationCallback: ((notification: JsonRpcResponse) => void) | null = null
    private notificationController: AbortController | null = null

    constructor(endpoint: string = 'http://localhost:8002') {
        this.endpoint = endpoint
    }

    /**
     * 요청을 보내고 스트리밍 응답 수신
     */
    async sendRequest(method: string, params?: any, onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        // 고유한 요청 ID 생성
        const id = uuidv4()

        // JSON-RPC 요청 객체 생성
        const request: JsonRpcRequest = {
            jsonrpc: '2.0',
            id,
            method,
            params
        }

        // HTTP POST 요청 전송
        const response = await fetch(this.endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify(request)
        })

        console.log(response)

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`)
        }

        if (!response.body) {
            throw new Error('No response body')
        }

        // 스트리밍 응답 파싱
        const messages: JsonRpcResponse[] = []
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        // 청크 단위로 데이터 읽기
        while (true) {
            const {done, value} = await reader.read()
            if (done) break

            buffer += decoder.decode(value, {stream: true})

            // 청크 JSON 처리 (각 청크는 \n으로 끝남)
            let lines = buffer.split('\n')
            buffer = lines.pop() || ''

            {
                /*
                for (const line of lines) {
                    const trimmedLine = line.trim()
                    if (trimmedLine) {
                        // [핵심 수정]: 16진수 문자열만으로 이루어진 줄(청크 크기 헤더)을 건너뜁니다.
                        // 유효한 JSON 객체는 '{', '[', '"', '0-9', 't', 'f', 'n' 등으로 시작해야 합니다.
                        if (trimmedLine.match(/^[0-9A-Fa-f]+$/)) {
                            // 이 줄은 청크 크기 정보(예: "BF")일 가능성이 높으므로 출력 X
                            // console.log("Skipping Chunk Size Header:", trimmedLine); // 디버깅용
                            continue
                        }

                        try {
                            const obj: JsonRpcResponse = JSON.parse(trimmedLine)
                            messages.push(obj)
                        } catch (e) {
                            console.error('청크 파싱 실패: 서버가 예상치 않은 데이터를 보냈거나 형식이 잘못됨.', e, '라인:', trimmedLine)
                        }
                    }
                }
            */
            }
            for (const line of lines) {
                const trimmedLine = line.trim()
                if (trimmedLine) {
                    if (trimmedLine.match(/^[0-9A-Fa-f]+$/)) continue

                    try {
                        const obj: JsonRpcResponse = JSON.parse(trimmedLine)

                        // 실시간 콜백
                        if (onMessage) onMessage(obj)

                        // 기존 배열에도 저장
                        messages.push(obj)
                    } catch (e) {
                        console.error('청크 파싱 실패:', e, '라인:', trimmedLine)
                    }
                }
            }
        }

        // 남은 버퍼 처리
        if (buffer.trim() && !buffer.match(/^[0-9A-Fa-f]+$/)) {
            try {
                const obj: JsonRpcResponse = JSON.parse(buffer)
                if (onMessage) onMessage(obj)
            } catch (e) {
                console.error('마지막 청크 파싱 실패:', e)
            }
        }
    }

    /**
     * 단일 응답 요청 (일반 JSON)
     */
    async sendSingleRequest(method: string, params?: any): Promise<JsonRpcResponse> {
        const id = uuidv4()
        const request: JsonRpcRequest = {
            jsonrpc: '2.0',
            id,
            method,
            params
        }

        const response = await fetch(this.endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify(request)
        })

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`)
        }

        return await response.json()
    }

    /**
     * 1. MCP 초기화 전송 (단일 응답)
     */
    async initialize(onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        const response = await this.sendSingleRequest('initialize', {
            protocolVersion: '2025-06-18',
            capabilities: {
                streamableHttp: true,
                notifications: true
            },
            clientInfo: {
                name: 'mcp-streamable-http-client',
                version: '1.0.0'
            }
        })
        if (onMessage) onMessage(response)
    }

    /**
     * 2. Echo 요청 전송 (단일 응답)
     */
    async echo(message: string, onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        const response = await this.sendSingleRequest('echo', {message})
        if (onMessage) onMessage(response)
    }

    /**
     * 3. Stream 요청 전송 (실시간 처리용)
     * @param onMessage 청크가 도착할 때마다 호출되는 콜백
     */
    async stream(onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        return this.sendRequest('stream', {}, onMessage)
    }

    /**
     * 알림 수신 시작
     */
    async startNotifications(callback: (notification: JsonRpcResponse) => void): Promise<void> {
        this.notificationCallback = callback
        this.notificationController = new AbortController()

        const id = uuidv4()
        const request: JsonRpcRequest = {
            jsonrpc: '2.0',
            id,
            method: 'startNotifications',
            params: {}
        }

        try {
            const response = await fetch(this.endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json'
                },
                body: JSON.stringify(request),
                signal: this.notificationController.signal
            })

            if (!response.ok) {
                throw new Error(`알림 시작 실패: ${response.status}`)
            }

            if (!response.body) {
                throw new Error('응답 본문 없음')
            }

            // 알림 스트림 처리
            const reader = response.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''

            while (true) {
                try {
                    const {done, value} = await reader.read()
                    if (done) break

                    buffer += decoder.decode(value, {stream: true})

                    // 청크 JSON 처리
                    let lines = buffer.split('\n')
                    buffer = lines.pop() || ''

                    for (const line of lines) {
                        const trimmedLine = line.trim()
                        if (trimmedLine) {
                            if (trimmedLine.match(/^[0-9A-Fa-f]+$/)) continue

                            try {
                                const obj: JsonRpcResponse = JSON.parse(line)
                                if (this.notificationCallback) {
                                    this.notificationCallback(obj)
                                }
                            } catch (e) {
                                console.error('알림 파싱 실패:', e)
                            }
                        }
                    }
                } catch (error: any) {
                    if (error.name === 'AbortError') {
                        console.log('사용자가 알림을 중지했습니다')
                        break
                    }
                    throw error
                }
            }

            // 남은 버퍼 처리
            if (buffer.trim() && !buffer.match(/^[0-9A-Fa-f]+$/)) {
                try {
                    const obj: JsonRpcResponse = JSON.parse(buffer)
                    if (this.notificationCallback) {
                        this.notificationCallback(obj)
                    }
                } catch (e) {
                    console.error('마지막 청크 파싱 실패:', e)
                }
            }
        } catch (error: any) {
            if (error.name !== 'AbortError') {
                console.error('알림 스트림 오류:', error)
                throw error
            }
        }
    }

    /**
     * 알림 수신 중지
     */
    stopNotifications(): void {
        if (this.notificationController) {
            this.notificationController.abort()
            this.notificationController = null
        }
        this.notificationCallback = null
    }

    /**
     * 클라이언트 연결 해제
     */
    disconnect(): void {
        this.stopNotifications()
    }
}

// React 컴포넌트에서 사용하기 위한 export
export const createStreamableHttpClient = (endpoint?: string) => new McpStreamableHttpClient(endpoint)
