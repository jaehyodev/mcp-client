import {useRef, useState} from 'react'
import {McpSSEClient, createSSEClient} from '../../app/mcpClientSSE'
import {LogEntry} from '../../types/mcp'

/**
 * SSE MCP 클라이언트 훅
 * Server-Sent Events를 사용한 MCP 통신 관리
 */
export function useSSEClient(appendLog: (transport: 'sse', message: string, type: LogEntry['type']) => void) {
    const clientRef = useRef<McpSSEClient | null>(null)
    const [notificationsActive, setNotificationsActive] = useState(false)

    const handleInitRequest = async () => {
        try {
            if (!clientRef.current) {
                clientRef.current = createSSEClient()
            }

            appendLog('sse', '→ POST Init 요청 (POST /messages)', 'request')
            const response = await clientRef.current.initialize()
            appendLog('sse', `← POST Init 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
        }
    }

    const handleEchoRequest = async () => {
        try {
            if (!clientRef.current) {
                clientRef.current = createSSEClient()
            }

            const message = `SSE Echo Test - ${new Date().toISOString()}`
            appendLog('sse', `→ POST Echo 요청: "${message}" (POST /messages)`, 'request')

            const response = await clientRef.current.echo(message)
            appendLog('sse', `← POST Echo 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
        }
    }

    const handleNotifications = async () => {
        try {
            if (notificationsActive) {
                clientRef.current?.disconnect()
                clientRef.current = null
                setNotificationsActive(false)
                appendLog('sse', 'SSE 연결 종료됨', 'info')
            } else {
                if (!clientRef.current) {
                    clientRef.current = createSSEClient()
                }

                clientRef.current.connect((response) => {
                    appendLog('sse', `← SSE 메시지: ${JSON.stringify(response)}`, 'response')
                })
                appendLog('sse', '✓ SSE 연결 시작 (모든 응답 수신 중)', 'info')
                setNotificationsActive(true)
            }
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
            setNotificationsActive(false)
        }
    }

    return {
        handleInitRequest,
        handleEchoRequest,
        handleNotifications,
        notificationsActive
    }
}
