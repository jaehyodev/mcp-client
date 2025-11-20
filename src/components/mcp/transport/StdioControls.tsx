interface StdioControlsProps {
    onInit: () => void
    onEcho: () => void
}

/**
 * Stdio 전송 방식 제어 버튼 컴포넌트
 * Init, Echo 요청 버튼 제공
 */
export function StdioControls({onInit, onEcho}: StdioControlsProps) {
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
        </>
    )
}
