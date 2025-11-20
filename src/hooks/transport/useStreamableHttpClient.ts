import {useRef, useState} from 'react'
import {McpStreamableHttpClient, createStreamableHttpClient} from '../../app/mcpClientStreamableHttp'
import {LogEntry} from '../../types/mcp'

/**
 * Streamable HTTP MCP 클라이언트 훅
 * HTTP 스트리밍과 SSE를 조합한 MCP 통신 관리
 */
export function useStreamableHttpClient(appendLog: (transport: 'streamableHttp', message: string, type: LogEntry['type']) => void) {
    const clientRef = useRef<McpStreamableHttpClient | null>(null)
    const [notificationsActive, setNotificationsActive] = useState(false)

    const handleInit = async () => {
        try {
            if (!clientRef.current) clientRef.current = createStreamableHttpClient()

            appendLog('streamableHttp', '→ HTTP Init 요청', 'request')

            await clientRef.current.initialize((resp) => {
                appendLog('streamableHttp', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    const handleRequest = async () => {
        try {
            if (!clientRef.current) clientRef.current = createStreamableHttpClient()

            const message = `HTTP Echo Test - ${new Date().toISOString()}`
            appendLog('streamableHttp', `→ Echo 요청: "${message}"`, 'request')

            await clientRef.current.echo(message, (resp) => {
                appendLog('streamableHttp', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    const handleStream = async () => {
        try {
            if (!clientRef.current) clientRef.current = createStreamableHttpClient()

            appendLog('streamableHttp', '→ 스트림 요청 전송', 'request')

            await clientRef.current.stream((resp) => {
                appendLog('streamableHttp', `← 스트림 청크: ${JSON.stringify(resp)}`, 'response')
            })

            appendLog('streamableHttp', '스트림 종료', 'info')
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    const handleNotifications = async () => {
        try {
            if (!clientRef.current) clientRef.current = createStreamableHttpClient()

            if (notificationsActive) {
                clientRef.current.disconnectGetSse()
                setNotificationsActive(false)
                appendLog('streamableHttp', 'GET SSE 연결 종료됨', 'info')
            } else {
                appendLog('streamableHttp', '→ GET SSE 연결 시작 (장기 연결)', 'request')
                setNotificationsActive(true)

                clientRef.current.connectGetSse((message) => {
                    appendLog('streamableHttp', `← GET SSE 메시지: ${JSON.stringify(message)}`, 'response')
                })
                appendLog('streamableHttp', '✓ GET SSE 연결 시작됨', 'info')
            }
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
            setNotificationsActive(false)
        }
    }

    return {
        handleInit,
        handleRequest,
        handleStream,
        handleNotifications,
        notificationsActive
    }
}
