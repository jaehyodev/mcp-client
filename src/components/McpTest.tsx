'use client'

import {useState} from 'react'
import {TransportType} from '../types/mcp'
import {useTransportLogs} from '../hooks/useTransportLogs'
import {useStdioClient} from '../hooks/transport/useStdioClient'
import {useSSEClient} from '../hooks/transport/useSSEClient'
import {useStreamableHttpClient} from '../hooks/transport/useStreamableHttpClient'
import {TransportTabs} from './mcp/TransportTabs'
import {ConsoleLog} from './mcp/ConsoleLog'
import {StdioControls} from './mcp/transport/StdioControls'
import {SSEControls} from './mcp/transport/SSEControls'
import {StreamableHttpControls} from './mcp/transport/StreamableHttpControls'

/**
 * MCP 멀티 트랜스포트 클라이언트 테스트 페이지
 * Stdio, SSE, Streamable HTTP 세 가지 전송 방식을 탭으로 전환하며 테스트할 수 있는 UI를 제공
 */
export default function McpPage() {
    const [activeTab, setActiveTab] = useState<TransportType>('streamableHttp')
    const {appendLog, getLogs, clearLogs} = useTransportLogs()

    // 각 전송 방식별 클라이언트 훅
    const stdioClient = useStdioClient(appendLog)
    const sseClient = useSSEClient(appendLog)
    const httpClient = useStreamableHttpClient(appendLog)

    return (
        <div className="min-h-screen w-full bg-gradient-to-br from-gray-900 to-gray-800 p-8">
            <div className="max-w-6xl mx-auto">
                <div className="bg-gray-800 rounded-2xl shadow-2xl overflow-hidden">
                    {/* 헤더 */}
                    <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-6">
                        <h1 className="text-3xl font-bold text-white text-center">MCP Multi-Transport Client</h1>
                        <p className="text-blue-100 text-center mt-2">Stdio, SSE, Streamable HTTP 통신 테스트</p>
                    </div>

                    {/* 탭 */}
                    <TransportTabs activeTab={activeTab} onTabChange={setActiveTab} />

                    {/* 조작 버튼 */}
                    <div className="p-6 bg-gray-850 border-b border-gray-700">
                        <div className="flex flex-wrap gap-3 justify-center">
                            {activeTab === 'stdio' && (
                                <StdioControls onInit={stdioClient.handleInit} onEcho={stdioClient.handleRequest} />
                            )}

                            {activeTab === 'sse' && (
                                <SSEControls
                                    onConnect={sseClient.handleNotifications}
                                    onInit={sseClient.handleInitRequest}
                                    onEcho={sseClient.handleEchoRequest}
                                    isConnected={sseClient.notificationsActive}
                                />
                            )}

                            {activeTab === 'streamableHttp' && (
                                <StreamableHttpControls
                                    onInit={httpClient.handleInit}
                                    onEcho={httpClient.handleRequest}
                                    onStream={httpClient.handleStream}
                                    onConnect={httpClient.handleNotifications}
                                    isConnected={httpClient.notificationsActive}
                                />
                            )}

                            <button
                                onClick={() => clearLogs(activeTab)}
                                className="px-5 py-2.5 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105 ml-auto">
                                <span className="text-xl">🗑️</span>
                            </button>
                        </div>
                    </div>

                    {/* 콘솔 */}
                    <div className="p-6">
                        <ConsoleLog logs={getLogs(activeTab)} transport={activeTab} />
                    </div>
                </div>
            </div>
        </div>
    )
}
