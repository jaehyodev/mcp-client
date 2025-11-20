// 전송 방식
export type TransportType = 'stdio' | 'sse' | 'streamableHttp'

// 로그 항목
export interface LogEntry {
    timestamp: Date
    message: string
    type: 'request' | 'response' | 'notification' | 'error' | 'info'
}

// 탭 구성
export interface TabConfig {
    id: TransportType
    label: string
}

// 탭 설정
export const TABS: TabConfig[] = [
    {
        id: 'stdio',
        label: 'Stdio'
    },
    {
        id: 'sse',
        label: 'SSE'
    },
    {
        id: 'streamableHttp',
        label: 'Streamable HTTP'
    }
]
