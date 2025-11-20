import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from './types/jsonrpc'

/**
 * MCP SSE 클라이언트 (POST 요청 + GET SSE 알림)
 */
export class McpSSEClient {
    private notificationSource: EventSource | null = null // 알림 SSE 객체
    private notificationCallback: ((notification: JsonRpcResponse) => void) | null = null
    private baseUrl: string // POST 요청용 URL
    private sseUrl: string // 알림 GET용 URL

    constructor(baseUrl: string = 'http://localhost:8001', sseUrl: string = 'http://localhost:8001/notifications') {
        this.baseUrl = baseUrl
        this.sseUrl = sseUrl
    }

    // ==============================
    // POST 요청 (initialize, echo, stream)
    // ==============================
    private async postRequest(method: string, params?: any, onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        const id = uuidv4()
        const request: JsonRpcRequest = {jsonrpc: '2.0', id, method, params}

        const res = await fetch(this.baseUrl, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(request)
        })

        const text = await res.text()
        console.log('raw response:', text)
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`)
        const data = await res.json()
        console.log(data)
        return [data]
    }

    /**
     * 1. MCP 초기화 전송
     */
    async initialize(onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        return this.postRequest(
            'initialize',
            {
                protocolVersion: '2025-06-18',
                capabilities: {
                    streamableHttp: true,
                    notifications: true
                },
                clientInfo: {
                    name: 'mcp-sse-client',
                    version: '1.0.0'
                }
            },
            onMessage
        )
    }

    /**
     * 2. Echo 요청 전송
     */
    async echo(message: string, onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        return this.postRequest('echo', {message}, onMessage)
    }

    /**
     * 3. Stream 요청 전송 (실시간 처리용)
     * @param onMessage 청크가 도착할 때마다 호출되는 콜백
     */
    async stream(onMessage?: (msg: JsonRpcResponse) => void): Promise<void> {
        return this.postRequest('stream', {}, onMessage)
    }

    // ==============================
    // SSE 알림 (GET)
    // ==============================
    startNotifications(callback: (notification: JsonRpcResponse) => void): void {
        this.notificationCallback = callback

        // 기존 연결이 있으면 종료
        if (this.notificationSource) this.notificationSource.close()

        // EventSource GET 연결
        this.notificationSource = new EventSource(this.sseUrl)
        this.notificationSource.onmessage = (event) => {
            try {
                const data: JsonRpcResponse = JSON.parse(event.data)
                if (this.notificationCallback) this.notificationCallback(data)
            } catch (err) {
                console.error('알림 파싱 실패:', err)
            }
        }

        this.notificationSource.onerror = (err) => {
            console.error('SSE 오류:', err)
            // 필요시 자동 재연결 로직 추가 가능
        }
    }

    stopNotifications(): void {
        if (this.notificationSource) {
            this.notificationSource.close()
            this.notificationSource = null
        }
        this.notificationCallback = null
    }

    disconnect(): void {
        this.stopNotifications()
    }
}

export const createSSEClient = (baseUrl?: string, sseUrl?: string) => new McpSSEClient(baseUrl, sseUrl)
