interface StreamableHttpControlsProps {
    onInit: () => void
    onEcho: () => void
    onStream: () => void
    onConnect: () => void
    isConnected: boolean
}

/**
 * Streamable HTTP 전송 방식 제어 버튼 컴포넌트
 * Init, Echo, Stream 요청 및 SSE 연결/해제 버튼 제공
 */
export function StreamableHttpControls({onInit, onEcho, onStream, onConnect, isConnected}: StreamableHttpControlsProps) {
    return (
        <>
            <button
                onClick={onInit}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                POST Init
            </button>
            <button
                onClick={onEcho}
                className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                POST Echo
            </button>
            <button
                onClick={onStream}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                POST Stream
            </button>
            <button
                onClick={onConnect}
                className={`px-3 py-1.5 ${
                    isConnected ? 'bg-red-600 hover:bg-red-700' : 'bg-yellow-600 hover:bg-yellow-700'
                } text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105`}>
                {isConnected ? 'GET SSE 연결 종료' : 'GET SSE 연결 시작'}
            </button>
        </>
    )
}
