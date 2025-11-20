import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from './types/jsonrpc'

/**
 * 브라우저용 MCP Stdio 클라이언트
 * Next.js API Route를 통해 서버 사이드에서 stdio 통신을 프록시합니다.
 */

/**
 * 브라우저에서 사용 가능한 Stdio 클라이언트
 */
export class McpStdioBrowserClient {
    private connectionId: string | null = null
    private apiEndpoint = '/api/stdio'

    /**
     * stdio 서버 연결
     */
    async connect(): Promise<void> {
        try {
            const response = await fetch(this.apiEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'connect'
                })
            })

            if (!response.ok) {
                throw new Error(`연결 실패: ${response.status}`)
            }

            const data = await response.json()
            this.connectionId = data.connectionId

            console.log('Stdio 연결 성공:', data)
        } catch (error) {
            console.error('Stdio 연결 오류:', error)
            throw error
        }
    }

    /**
     * stdio 서버에 요청 전송
     */
    async sendRequest(method: string, params?: any): Promise<JsonRpcResponse> {
        if (!this.connectionId) {
            throw new Error('연결되지 않았습니다. connect()를 먼저 호출하세요.')
        }

        try {
            const response = await fetch(this.apiEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'request',
                    connectionId: this.connectionId,
                    data: {
                        id: uuidv4(),
                        method,
                        params
                    }
                })
            })

            if (!response.ok) {
                throw new Error(`요청 실패: ${response.status}`)
            }

            const data = await response.json()
            return data as JsonRpcResponse
        } catch (error) {
            console.error('요청 오류:', error)
            throw error
        }
    }

    /**
     * MCP 초기화
     */
    async initialize(): Promise<JsonRpcResponse> {
        return this.sendRequest('initialize', {
            protocolVersion: '2024-11-05',
            capabilities: {
                roots: {
                    listChanged: true
                },
                sampling: {},
                elicitation: {
                    form: {},
                    url: {}
                },
                tasks: {
                    requests: {
                        elicitation: {
                            create: {}
                        },
                        sampling: {
                            createMessage: {}
                        }
                    }
                }
            },
            clientInfo: {
                name: 'ExampleClient',
                title: 'Example Client Display Name',
                version: '1.0.0',
                description: 'An example MCP client application',
                icons: [
                    {
                        src: 'https://example.com/icon.png',
                        mimeType: 'image/png',
                        sizes: ['48x48']
                    }
                ],
                websiteUrl: 'https://example.com'
            }
        })
    }

    /**
     * Echo 요청
     */
    async echo(message: string): Promise<JsonRpcResponse> {
        return this.sendRequest('echo', {message})
    }

    /**
     * 연결 종료
     */
    async disconnect(): Promise<void> {
        if (!this.connectionId) {
            return
        }

        try {
            await fetch(this.apiEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'disconnect',
                    connectionId: this.connectionId
                })
            })

            this.connectionId = null
            console.log('Stdio 연결 종료')
        } catch (error) {
            console.error('연결 종료 오류:', error)
        }
    }
}

// React 컴포넌트에서 사용할 수 있도록 export
export const createStdioBrowserClient = () => new McpStdioBrowserClient()
