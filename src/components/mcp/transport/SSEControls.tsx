interface SSEControlsProps {
    onConnect: () => void
    onInit: () => void
    onEcho: () => void
    isConnected: boolean
}

export function SSEControls({onConnect, onInit, onEcho, isConnected}: SSEControlsProps) {
    return (
        <>
            <button
                onClick={onConnect}
                className={`px-3 py-1.5 ${
                    isConnected ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'
                } text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105`}>
                {isConnected ? 'GET SSE 연결 종료' : 'GET SSE 연결 시작'}
            </button>
            <button
                onClick={onInit}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                POST Init
            </button>
            <button
                onClick={onEcho}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg shadow-lg transition-all duration-200 transform hover:scale-105">
                POST Echo
            </button>
        </>
    )
}
