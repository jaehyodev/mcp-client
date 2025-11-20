import {LogEntry, TransportType} from '../../types/mcp'

interface ConsoleLogProps {
    logs: LogEntry[]
    transport: TransportType
}

/**
 * 콘솔 로그 표시 컴포넌트
 * MCP 통신 로그를 시간, 타입별 색상으로 표시
 */
export function ConsoleLog({logs, transport}: ConsoleLogProps) {
    const formatTime = (date: Date) => {
        return date.toLocaleTimeString('ko-KR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            fractionalSecondDigits: 3
        })
    }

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
        <div className="bg-gray-950 rounded-lg shadow-inner">
            {/* 콘솔 헤더 */}
            <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-800">
                <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                <span className="ml-2 text-gray-400 text-sm font-mono">Console - {transport.toUpperCase()}</span>
                <span className="ml-auto text-gray-500 text-xs">{logs.length} logs</span>
            </div>

            {/* 콘솔 본문 */}
            <div className="p-4 max-h-96 overflow-y-auto custom-scrollbar">
                {logs.length === 0 ? (
                    <div className="text-gray-500 font-mono text-sm italic text-center py-8">
                        로그가 없습니다. 버튼을 클릭하여 시작하세요...
                    </div>
                ) : (
                    <div className="space-y-1">
                        {logs.map((entry, i) => (
                            <div key={i} className={`font-mono text-sm ${getLogColor(entry.type)}`}>
                                <span className="text-gray-400">[{formatTime(entry.timestamp)}]</span> {entry.message}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
