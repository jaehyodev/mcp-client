import {useRef} from 'react'
import {McpStdioBrowserClient, createStdioBrowserClient} from '../../app/mcpClientStdioBrowser'
import {LogEntry} from '../../types/mcp'

/**
 * Stdio MCP 클라이언트 훅
 * Next.js API 라우트를 통해 서버 사이드에서 Python 프로세스와 통신
 */
export function useStdioClient(appendLog: (transport: 'stdio', message: string, type: LogEntry['type']) => void) {
    const clientRef = useRef<McpStdioBrowserClient | null>(null)

    const handleInit = async () => {
        try {
            if (!clientRef.current) {
                clientRef.current = createStdioBrowserClient()
                appendLog('stdio', '→ Stdio 클라이언트 생성 및 서버 연결 중...', 'info')
                await clientRef.current.connect()
                appendLog('stdio', '✓ Stdio 서버 연결 성공', 'info')
            }

            appendLog('stdio', '→ POST Init 요청', 'request')
            const response = await clientRef.current.initialize()
            appendLog('stdio', `← POST Init 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('stdio', `오류: ${error.message}`, 'error')
            appendLog('stdio', 'Python 서버가 실행 중인지 확인하세요: yarn server:stdio', 'info')
        }
    }

    const handleRequest = async () => {
        try {
            if (!clientRef.current) {
                clientRef.current = createStdioBrowserClient()
                await clientRef.current.connect()
                appendLog('stdio', '✓ Stdio 서버 연결 성공', 'info')
            }

            const message = `Stdio Echo Test - ${new Date().toISOString()}`
            appendLog('stdio', `→ Echo 요청: "${message}"`, 'request')

            const response = await clientRef.current.echo(message)
            appendLog('stdio', `← Echo 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('stdio', `오류: ${error.message}`, 'error')
        }
    }

    return {
        handleInit,
        handleRequest
    }
}
