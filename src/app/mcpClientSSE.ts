import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from './types/jsonrpc'

/**
 * MCP SSE 클라이언트 (공식 표준)
 * - POST /messages: 클라이언트 → 서버 요청 전송 (202 Accepted 응답)
 * - GET /sse: 서버 → 클라이언트 응답 수신 (SSE 스트림)
 */
export class McpSSEClient {
    private sseSource: EventSource | null = null // SSE 연결 객체
    private messageCallback: ((message: JsonRpcResponse) => void) | null = null
    private messagesUrl: string // POST 메시지 전송 URL
    private sseUrl: string // SSE 수신 URL

    constructor(baseUrl: string = 'http://localhost:8001') {
        this.messagesUrl = `${baseUrl}/messages`
        this.sseUrl = `${baseUrl}/sse`
    }

    // ==============================
    // SSE 연결 시작 (먼저 호출 필요)
    // ==============================
    connect(callback: (message: JsonRpcResponse) => void): void {
        this.messageCallback = callback

        // 기존 연결이 있으면 종료
        if (this.sseSource) this.sseSource.close()

        // EventSource GET 연결
        this.sseSource = new EventSource(this.sseUrl)
        this.sseSource.onopen = () => {
            console.log('SSE 연결 성공')
        }

        this.sseSource.onmessage = (event: MessageEvent) => {
            try {
                const data: JsonRpcResponse = JSON.parse(event.data)
                console.log('SSE 수신:', data)
                if (this.messageCallback) this.messageCallback(data)
            } catch (err) {
                console.error('SSE 메시지 파싱 실패:', err)
            }
        }

        this.sseSource.onerror = (ev) => {
            console.error('SSE 연결 오류', ev)
            // 필요시 자동 재연결 로직 추가 가능
        }
    }

    // ==============================
    // POST 요청 (initialize, echo 등) - JSON-RPC 응답 반환
    // ==============================
    private async postRequest(method: string, params?: any): Promise<JsonRpcResponse> {
        const id = uuidv4()
        const request: JsonRpcRequest = {jsonrpc: '2.0', id, method, params}

        console.log('POST 요청:', request)

        const res = await fetch(this.messagesUrl, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(request)
        })

        console.log('POST 응답 상태:', res.status)

        // 에러 처리
        if (!res.ok) {
            const errorText = await res.text()
            throw new Error(`HTTP ${res.status}: ${errorText}`)
        }

        // JSON-RPC 응답 파싱
        const response: JsonRpcResponse = await res.json()
        console.log('POST 응답 데이터:', response)

        return response
    }

    /**
     * 1. MCP 초기화 전송
     */
    async initialize(): Promise<JsonRpcResponse> {
        return await this.postRequest('initialize', {
            protocolVersion: '2025-06-18',
            capabilities: {sse: true},
            clientInfo: {name: 'mcp-sse-client', version: '1.0.0'}
        })
    }

    /**
     * 2. Echo 요청 전송
     */
    async echo(message: string): Promise<JsonRpcResponse> {
        return await this.postRequest('echo', {message})
    }

    /**
     * 3. 리소스 목록 요청
     */
    async listResources(): Promise<JsonRpcResponse> {
        return await this.postRequest('resources/list', {})
    }

    /**
     * 4. 도구 목록 요청
     */
    async listTools(): Promise<JsonRpcResponse> {
        return await this.postRequest('tools/list', {})
    }

    // ==============================
    // 연결 종료
    // ==============================
    disconnect(): void {
        if (this.sseSource) {
            this.sseSource.close()
            this.sseSource = null
        }
        this.messageCallback = null
    }
}

export const createSSEClient = (baseUrl?: string) => new McpSSEClient(baseUrl)
