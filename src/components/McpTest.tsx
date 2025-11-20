'use client'

import {useState, useCallback, useRef} from 'react'

// 모든 클라이언트 타입 가져오기
import {McpStreamableHttpClient, createStreamableHttpClient} from '../app/mcpClientStreamableHttp'
import {McpSSEClient, createSSEClient} from '../app/mcpClientSSE'
import {McpStdioBrowserClient, createStdioBrowserClient} from '../app/mcpClientStdioBrowser'

// 탭 구성
interface TabConfig {
    id: TransportType
    label: string
    description: string
}

// 전송 방식
type TransportType = 'stdio' | 'sse' | 'streamableHttp'

// 로그 항목
interface LogEntry {
    timestamp: Date
    message: string
    type: 'request' | 'response' | 'notification' | 'error' | 'info'
}

// 탭 설정
const TABS: TabConfig[] = [
    {
        id: 'stdio',
        label: 'Stdio',
        description: 'Node.js 프로세스 통신 (스트림/알림 미지원)'
    },
    {
        id: 'sse',
        label: 'SSE',
        description: 'Server-Sent Events (단방향 스트리밍)'
    },
    {
        id: 'streamableHttp',
        label: 'Streamable HTTP',
        description: 'HTTP Chunked Transfer (양방향 스트리밍)'
    }
]

export default function McpTest() {
    // 활성화된 탭 상태
    const [activeTab, setActiveTab] = useState<TransportType>('streamableHttp')

    // 전송 방식별 로그 상태
    const [stdioLogs, setStdioLogs] = useState<LogEntry[]>([])
    const [sseLogs, setSseLogs] = useState<LogEntry[]>([])
    const [httpLogs, setHttpLogs] = useState<LogEntry[]>([])

    // 클라이언트 참조
    const stdioClientRef = useRef<McpStdioBrowserClient | null>(null)
    const sseClientRef = useRef<McpSSEClient | null>(null)
    const httpClientRef = useRef<McpStreamableHttpClient | null>(null)

    // 알림 활성화 상태
    const [sseNotificationsActive, setSseNotificationsActive] = useState(false)
    const [httpNotificationsActive, setHttpNotificationsActive] = useState(false)

    // 활성 탭 로그 가져오기
    const getCurrentLogs = () => {
        switch (activeTab) {
            case 'stdio':
                return stdioLogs
            case 'sse':
                return sseLogs
            case 'streamableHttp':
                return httpLogs
        }
    }

    // 로그 추가
    const appendLog = useCallback((transport: TransportType, message: string, type: LogEntry['type'] = 'info') => {
        const entry: LogEntry = {
            timestamp: new Date(), // 이벤트 내부에서만 Date 생성
            message,
            type
        }

        switch (transport) {
            case 'stdio':
                setStdioLogs((prev) => [...prev, entry])
                break
            case 'sse':
                setSseLogs((prev) => [...prev, entry])
                break
            case 'streamableHttp':
                setHttpLogs((prev) => [...prev, entry])
                break
        }
    }, [])

    // 로그 초기화
    const clearLogs = () => {
        switch (activeTab) {
            case 'stdio':
                setStdioLogs([])
                break
            case 'sse':
                setSseLogs([])
                break
            case 'streamableHttp':
                setHttpLogs([])
                break
        }
    }

    // Stdio 핸들러
    const handleStdioInit = async () => {
        try {
            if (!stdioClientRef.current) {
                stdioClientRef.current = createStdioBrowserClient()
                appendLog('stdio', '→ Stdio 클라이언트 생성 및 서버 연결 중...', 'info')
                await stdioClientRef.current.connect()
                appendLog('stdio', '✓ Stdio 서버 연결 성공', 'info')
            }

            appendLog('stdio', '→ 초기화 요청 전송', 'request')
            const response = await stdioClientRef.current.initialize()
            appendLog('stdio', `← 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('stdio', `오류: ${error.message}`, 'error')
            appendLog('stdio', 'Python 서버가 실행 중인지 확인하세요: yarn server:stdio', 'info')
        }
    }

    const handleStdioRequest = async () => {
        try {
            if (!stdioClientRef.current) {
                stdioClientRef.current = createStdioBrowserClient()
                await stdioClientRef.current.connect()
                appendLog('stdio', '✓ Stdio 서버 연결 성공', 'info')
            }

            const message = `Stdio Echo Test - ${new Date().toISOString()}` // 이벤트 내부에서 Date 생성
            appendLog('stdio', `→ Echo 요청: "${message}"`, 'request')

            const response = await stdioClientRef.current.echo(message)
            appendLog('stdio', `← 응답: ${JSON.stringify(response)}`, 'response')
        } catch (error: any) {
            appendLog('stdio', `오류: ${error.message}`, 'error')
        }
    }

    // SSE 핸들러
    const handleSSEInit = async () => {
        try {
            if (!sseClientRef.current) sseClientRef.current = createSSEClient()

            appendLog('sse', '→ SSE 초기화 요청 전송', 'request')
            const responses = await sseClientRef.current.initialize()

            responses.forEach((resp) => {
                appendLog('sse', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
        }
    }

    const handleSSERequest = async () => {
        try {
            if (!sseClientRef.current) sseClientRef.current = createSSEClient()

            const message = `SSE Echo Test - ${new Date().toISOString()}`
            appendLog('sse', `→ Echo 요청: "${message}"`, 'request')

            const responses = await sseClientRef.current.echo(message)
            responses.forEach((resp) => {
                appendLog('sse', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
        }
    }

    const handleSSEStream = async () => {
        try {
            if (!sseClientRef.current) sseClientRef.current = createSSEClient()

            appendLog('sse', '→ 스트림 요청 전송', 'request')
            const responses = await sseClientRef.current.stream()

            responses.forEach((resp) => {
                appendLog('sse', `← 스트림 청크: ${JSON.stringify(resp)}`, 'response')
            })

            appendLog('sse', '스트림 종료', 'info')
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
        }
    }

    const handleSSENotifications = async () => {
        try {
            if (!sseClientRef.current) sseClientRef.current = createSSEClient()

            if (sseNotificationsActive) {
                sseClientRef.current.stopNotifications()
                setSseNotificationsActive(false)
                appendLog('sse', '알림 중지됨', 'info')
            } else {
                appendLog('sse', '→ 알림 시작 요청 (5초마다 수신)', 'request')
                setSseNotificationsActive(true)

                await sseClientRef.current.startNotifications((notification) => {
                    appendLog('sse', `🔔 알림: ${JSON.stringify(notification)}`, 'notification')
                })
            }
        } catch (error: any) {
            appendLog('sse', `오류: ${error.message}`, 'error')
            setSseNotificationsActive(false)
        }
    }

    // Streamable HTTP 핸들러
    const handleHttpInit = async () => {
        try {
            if (!httpClientRef.current) httpClientRef.current = createStreamableHttpClient()

            appendLog('streamableHttp', '→ HTTP 초기화 요청 전송', 'request')

            await httpClientRef.current.initialize((resp) => {
                appendLog('streamableHttp', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    const handleHttpRequest = async () => {
        try {
            if (!httpClientRef.current) httpClientRef.current = createStreamableHttpClient()

            const message = `HTTP Echo Test - ${new Date().toISOString()}`
            appendLog('streamableHttp', `→ Echo 요청: "${message}"`, 'request')

            await httpClientRef.current.echo(message, (resp) => {
                appendLog('streamableHttp', `← 응답: ${JSON.stringify(resp)}`, 'response')
            })
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    {
        /*
    const handleHttpStream = async () => {
        try {
            if (!httpClientRef.current) httpClientRef.current = createStreamableHttpClient()

            appendLog('streamableHttp', '→ 스트림 요청 전송', 'request')
            const responses = await httpClientRef.current.stream()
            responses.forEach((resp) => {
                appendLog('streamableHttp', `← 스트림 청크: ${JSON.stringify(resp)}`, 'response')
            })

            appendLog('streamableHttp', '스트림 종료', 'info')
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }
    */
    }

    const handleHttpStream = async () => {
        try {
            if (!httpClientRef.current) httpClientRef.current = createStreamableHttpClient()

            appendLog('streamableHttp', '→ 스트림 요청 전송', 'request')

            // 콜백으로 실시간 처리
            await httpClientRef.current.stream((resp) => {
                appendLog('streamableHttp', `← 스트림 청크: ${JSON.stringify(resp)}`, 'response')
            })

            appendLog('streamableHttp', '스트림 종료', 'info')
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
        }
    }

    const handleHttpNotifications = async () => {
        try {
            if (!httpClientRef.current) httpClientRef.current = createStreamableHttpClient()

            if (httpNotificationsActive) {
                httpClientRef.current.stopNotifications()
                setHttpNotificationsActive(false)
                appendLog('streamableHttp', '알림 중지됨', 'info')
            } else {
                appendLog('streamableHttp', '→ 알림 시작 요청 (5초마다 수신)', 'request')
                setHttpNotificationsActive(true)

                await httpClientRef.current.startNotifications((notification) => {
                    appendLog('streamableHttp', `🔔 알림: ${JSON.stringify(notification)}`, 'notification')
                })
            }
        } catch (error: any) {
            appendLog('streamableHttp', `오류: ${error.message}`, 'error')
            setHttpNotificationsActive(false)
        }
    }

    // 시간 포맷
    const formatTime = (date: Date) => {
        return date.toLocaleTimeString('ko-KR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            fractionalSecondDigits: 3
        })
    }

    // 로그 타입별 색상
    const getLogColor = (type: LogEntry['type']) => {
        switch (type) {
            case 'request':
                return 'text-blue-400'
            case 'response':
                return 'text-green-400'
            case 'notification':
                return 'text-yellow-400'
            case 'error':
                return 'text-red-400'
            default:
                return 'text-gray-400'
        }
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 p-8">
            <div className="max-w-6xl mx-auto">
                <div className="bg-gray-800 rounded-2xl shadow-2xl overflow-hidden">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-6">
                        <h1 className="text-3xl font-bold text-white text-center">MCP Multi-Transport Client</h1>
                        <p className="text-blue-100 text-center mt-2">stdio, SSE, Streamable HTTP 통신 테스트</p>
                    </div>

                    {/* Tabs */}
                    <div className="border-b border-gray-700 bg-gray-900">
                        <div className="flex">
                            {TABS.map((tab) => (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`
                                        flex-1 px-6 py-4 font-medium transition-all duration-200
                                        ${
                                            activeTab === tab.id
                                                ? 'bg-gray-800 text-white border-b-2 border-blue-500'
                                                : 'text-gray-400 hover:text-white hover:bg-gray-800/50'
                                        }
                                    `}>
                                    <div>{tab.label}</div>
                                    <div className="text-xs mt-1 opacity-75">{tab.description}</div>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Control Buttons */}
                    <div className="p-6 bg-gray-850 border-b border-gray-700">
                        <div className="flex flex-wrap gap-3 justify-center">
                            {activeTab === 'stdio' && (
                                <>
                                    <button
                                        onClick={handleStdioInit}
                                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        초기화
                                    </button>
                                    <button
                                        onClick={handleStdioRequest}
                                        className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        단일 요청
                                    </button>
                                </>
                            )}

                            {activeTab === 'sse' && (
                                <>
                                    <button
                                        onClick={handleSSEInit}
                                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        초기화
                                    </button>
                                    <button
                                        onClick={handleSSERequest}
                                        className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        단일 요청
                                    </button>
                                    <button
                                        onClick={handleSSEStream}
                                        className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        스트림
                                    </button>
                                    <button
                                        onClick={handleSSENotifications}
                                        className={`px-5 py-2.5 ${
                                            sseNotificationsActive ? 'bg-red-600 hover:bg-red-700' : 'bg-yellow-600 hover:bg-yellow-700'
                                        } text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105`}>
                                        {sseNotificationsActive ? '알림 중지' : '알림 시작'}
                                    </button>
                                </>
                            )}

                            {activeTab === 'streamableHttp' && (
                                <>
                                    <button
                                        onClick={handleHttpInit}
                                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        초기화
                                    </button>
                                    <button
                                        onClick={handleHttpRequest}
                                        className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        단일 요청
                                    </button>
                                    <button
                                        onClick={handleHttpStream}
                                        className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                                        스트림
                                    </button>
                                    <button
                                        onClick={handleHttpNotifications}
                                        className={`px-5 py-2.5 ${
                                            httpNotificationsActive ? 'bg-red-600 hover:bg-red-700' : 'bg-yellow-600 hover:bg-yellow-700'
                                        } text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105`}>
                                        {httpNotificationsActive ? '알림 중지' : '알림 시작'}
                                    </button>
                                </>
                            )}

                            <button
                                onClick={clearLogs}
                                className="px-5 py-2.5 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105 ml-auto">
                                로그 지우기
                            </button>
                        </div>
                    </div>

                    {/* Console Logs */}
                    <div className="p-6">
                        <div className="bg-gray-950 rounded-lg shadow-inner">
                            {/* Console Header */}
                            <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-800">
                                <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                                <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                                <span className="ml-2 text-gray-400 text-sm font-mono">Console - {activeTab.toUpperCase()}</span>
                                <span className="ml-auto text-gray-500 text-xs">{getCurrentLogs().length} logs</span>
                            </div>

                            {/* Console Content */}
                            <div className="p-4 max-h-96 overflow-y-auto custom-scrollbar">
                                {getCurrentLogs().length === 0 ? (
                                    <div className="text-gray-500 font-mono text-sm italic text-center py-8">
                                        로그가 없습니다. 버튼을 클릭하여 시작하세요...
                                    </div>
                                ) : (
                                    <div className="space-y-1">
                                        {getCurrentLogs().map((entry, i) => (
                                            <div key={i} className={`font-mono text-sm ${getLogColor(entry.type)}`}>
                                                <span className="text-gray-400">[{formatTime(entry.timestamp)}]</span> {entry.message}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
