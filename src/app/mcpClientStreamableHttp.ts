import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from './types/jsonrpc'

/**
 * MCP Streamable HTTP 클라이언트 (MCP 2025-03-26 표준)
 *
 * MCP Streamable HTTP 특징:
 * - POST → application/json (단일 응답) 또는 text/event-stream (스트리밍)
 * - GET → text/event-stream (선택적 장기 연결)
 * - SSE 기반 스트리밍
 */

export class McpStreamableHttpClient {
    private endpoint: string
    private getSseSource: EventSource | null = null // GET SSE 연결
    private getSseCallback: ((message: JsonRpcResponse) => void) | null = null

    constructor(endpoint: string = 'http://localhost:8002') {
        this.endpoint = endpoint
    }

    /**
     * 단일 응답 요청 (application/json)
     * initialize, echo 같은 단일 요청에 사용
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
     * SSE 스트리밍 응답 요청 (POST → text/event-stream)
     * stream 같은 스트리밍 요청에 사용
     */
    async sendStreamRequest(method: string, params: any, onMessage: (msg: JsonRpcResponse) => void): Promise<void> {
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
                Accept: 'text/event-stream'
            },
            body: JSON.stringify(request)
        })

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`)
        }

        if (!response.body) {
            throw new Error('No response body')
        }

        // SSE 스트림 파싱
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
            const {done, value} = await reader.read()
            if (done) break

            buffer += decoder.decode(value, {stream: true})

            // SSE 형식 파싱: data: {json}\n\n
            const lines = buffer.split('\n\n')
            buffer = lines.pop() || ''

            for (const chunk of lines) {
                if (chunk.trim()) {
                    // "data: " 접두사 제거
                    const dataLine = chunk.split('\n').find((line) => line.startsWith('data: '))
                    if (dataLine) {
                        const jsonStr = dataLine.substring(6) // "data: " 제거
                        try {
                            const obj: JsonRpcResponse = JSON.parse(jsonStr)
                            onMessage(obj)
                        } catch (e) {
                            console.error('SSE 메시지 파싱 실패:', e, 'Line:', jsonStr)
                        }
                    }
                }
            }
        }
    }

    /**
     * 1. MCP 초기화 (POST → application/json)
     */
    async initialize(onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        const response = await this.sendSingleRequest('initialize', {
            protocolVersion: '2025-06-18',
            capabilities: {
                streamableHttp: true
            },
            clientInfo: {
                name: 'mcp-streamable-http-client',
                version: '1.0.0'
            }
        })
        if (onMessage) onMessage(response)
    }

    /**
     * 2. Echo 요청 (POST → application/json)
     */
    async echo(message: string, onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        const response = await this.sendSingleRequest('echo', {message})
        if (onMessage) onMessage(response)
    }

    /**
     * 3. Stream 요청 (POST → text/event-stream)
     * SSE 스트림으로 여러 메시지 수신
     */
    async stream(onMessage: (msg: JsonRpcResponse) => void): Promise<void> {
        return this.sendStreamRequest('stream', {}, onMessage)
    }

    /**
     * 4. GET SSE 연결 시작 (GET → text/event-stream)
     * 장기 연결로 서버에서 푸시하는 메시지 수신
     */
    connectGetSse(callback: (message: JsonRpcResponse) => void): void {
        this.getSseCallback = callback

        // 기존 연결이 있으면 종료
        if (this.getSseSource) this.getSseSource.close()

        // EventSource GET 연결
        this.getSseSource = new EventSource(this.endpoint)

        this.getSseSource.onopen = () => {
            console.log('GET SSE 연결 성공')
        }

        this.getSseSource.onmessage = (event: MessageEvent) => {
            try {
                const data: JsonRpcResponse = JSON.parse(event.data)
                console.log('GET SSE 수신:', data)
                if (this.getSseCallback) this.getSseCallback(data)
            } catch (err) {
                console.error('GET SSE 메시지 파싱 실패:', err)
            }
        }

        this.getSseSource.onerror = (ev) => {
            console.error('GET SSE 연결 오류', ev)
        }
    }

    /**
     * GET SSE 연결 종료
     */
    disconnectGetSse(): void {
        if (this.getSseSource) {
            this.getSseSource.close()
            this.getSseSource = null
            this.getSseCallback = null
            console.log('GET SSE 연결 종료')
        }
    }

    /**
     * 클라이언트 연결 해제
     */
    disconnect(): void {
        this.disconnectGetSse()
    }
}

// React 컴포넌트에서 사용하기 위한 export
export const createStreamableHttpClient = (endpoint?: string) => new McpStreamableHttpClient(endpoint)
