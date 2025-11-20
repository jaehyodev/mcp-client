import {useState, useCallback} from 'react'
import {LogEntry, TransportType} from '../types/mcp'

export function useTransportLogs() {
    const [stdioLogs, setStdioLogs] = useState<LogEntry[]>([])
    const [sseLogs, setSseLogs] = useState<LogEntry[]>([])
    const [httpLogs, setHttpLogs] = useState<LogEntry[]>([])

    // 로그 추가
    const appendLog = useCallback((transport: TransportType, message: string, type: LogEntry['type'] = 'info') => {
        const entry: LogEntry = {
            timestamp: new Date(),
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

    // 활성 탭 로그 가져오기
    const getLogs = (transport: TransportType) => {
        switch (transport) {
            case 'stdio':
                return stdioLogs
            case 'sse':
                return sseLogs
            case 'streamableHttp':
                return httpLogs
        }
    }

    // 로그 초기화
    const clearLogs = (transport: TransportType) => {
        switch (transport) {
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

    return {
        appendLog,
        getLogs,
        clearLogs
    }
}
