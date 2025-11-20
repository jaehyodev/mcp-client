import {NextRequest, NextResponse} from 'next/server'
import {spawn, ChildProcess} from 'child_process'
import {v4 as uuidv4} from 'uuid'
import {JsonRpcRequest, JsonRpcResponse} from '@/app/types/jsonrpc'

/**
 * Next.js API Route for Stdio MCP Communication
 * 브라우저에서 직접 stdio를 사용할 수 없으므로,
 * 서버 사이드에서 Python MCP 프로세스를 생성하고 관리
 */

// 연결 ID별로 Python 프로세스 관리
const processes = new Map<
    string,
    {
        process: ChildProcess // Python 자식 프로세스
        buffer: string // stdout 버퍼
        responseHandlers: Map<string | number, (response: any) => void> // 요청 ID별 응답 핸들러
    }
>()

/**
 * POST 요청 처리
 * 클라이언트로부터 MCP stdio 요청을 받아 Python 프로세스와 통신
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const {action, connectionId, data} = body

        switch (action) {
            case 'connect':
                return handleConnect()

            case 'request':
                return handleRequest(connectionId, data)

            case 'disconnect':
                return handleDisconnect(connectionId)

            default:
                return NextResponse.json({error: `알 수 없는 액션: ${action}`}, {status: 400})
        }
    } catch (error: any) {
        console.error('API Route 오류:', error)
        return NextResponse.json({error: error.message}, {status: 500})
    }
}

/**
 * 새로운 stdio 연결 생성
 */
function handleConnect(): NextResponse {
    const connectionId = uuidv4()

    try {
        // Python MCP 서버 프로세스 생성
        const pyProcess: ChildProcess = spawn('python', ['src/server/mcp_server.py', 'stdio'], {
            stdio: ['pipe', 'pipe', 'pipe'], // stdin, stdout, stderr
            shell: false,
            cwd: process.cwd()
        })

        if (!pyProcess.stdout || !pyProcess.stdin) {
            throw new Error('stdio 파이프 생성 실패')
        }

        // 연결 정보 초기화
        const connectionInfo = {
            process: pyProcess,
            buffer: '',
            responseHandlers: new Map<string | number, (response: any) => void>()
        }

        // stdout 데이터 수신 처리
        pyProcess.stdout.on('data', (data: Buffer) => {
            connectionInfo.buffer += data.toString()
            processBuffer(connectionInfo)
        })

        // stderr 로깅
        pyProcess.stderr?.on('data', (data: Buffer) => {
            console.error(`[Stdio Server ${connectionId}]:`, data.toString())
        })

        // 프로세스 에러 이벤트
        pyProcess.on('error', (error) => {
            console.error(`프로세스 오류 [${connectionId}]:`, error)
            processes.delete(connectionId)
        })

        // 프로세스 종료 이벤트
        pyProcess.on('exit', (code) => {
            console.log(`프로세스 종료 [${connectionId}]:`, code)
            processes.delete(connectionId)
        })

        // 전역 맵에 저장
        processes.set(connectionId, connectionInfo)

        return NextResponse.json({
            connectionId,
            status: 'connected',
            message: 'stdio 연결 성공'
        })
    } catch (error: any) {
        return NextResponse.json({error: `연결 실패: ${error.message}`}, {status: 500})
    }
}

/**
 * stdio 요청 처리
 */
async function handleRequest(connectionId: string, data: any): Promise<NextResponse> {
    const connection = processes.get(connectionId)

    if (!connection) {
        return NextResponse.json({error: '연결을 찾을 수 없습니다'}, {status: 404})
    }

    return new Promise((resolve) => {
        const requestId = data.id || uuidv4()
        const request: JsonRpcRequest = {
            jsonrpc: '2.0',
            id: requestId,
            method: data.method,
            params: data.params
        }

        // 응답 핸들러 등록
        connection.responseHandlers.set(requestId, (response: JsonRpcResponse) => {
            connection.responseHandlers.delete(requestId)
            resolve(NextResponse.json(response))
        })

        // Python 프로세스에 요청 전송
        connection.process.stdin?.write(JSON.stringify(request) + '\n')

        // 요청 타임아웃 (10초)
        setTimeout(() => {
            if (connection.responseHandlers.has(requestId)) {
                connection.responseHandlers.delete(requestId)
                resolve(
                    NextResponse.json(
                        {
                            jsonrpc: '2.0',
                            id: requestId,
                            error: {
                                code: -32603,
                                message: '요청 시간 초과'
                            }
                        },
                        {status: 504}
                    )
                )
            }
        }, 10000)
    })
}

/**
 * stdio 연결 종료
 */
function handleDisconnect(connectionId: string): NextResponse {
    const connection = processes.get(connectionId)

    if (!connection) {
        return NextResponse.json({error: '연결을 찾을 수 없습니다'}, {status: 404})
    }

    // 자식 프로세스 종료
    connection.process.kill()
    processes.delete(connectionId)

    return NextResponse.json({
        status: 'disconnected',
        message: 'stdio 연결 종료됨'
    })
}

/**
 * stdout 버퍼 처리
 * 완전한 JSON 응답 단위(Line)로 분리 후 응답 핸들러 호출
 */
function processBuffer(connection: {buffer: string; responseHandlers: Map<string | number, (response: any) => void>}) {
    const lines = connection.buffer.split('\n')
    connection.buffer = lines.pop() || '' // 불완전한 라인은 버퍼에 유지

    for (const line of lines) {
        if (line.trim()) {
            try {
                const response: JsonRpcResponse = JSON.parse(line)

                // 요청 ID에 맞는 핸들러 호출
                if (response.id && connection.responseHandlers.has(response.id)) {
                    const handler = connection.responseHandlers.get(response.id)
                    if (handler) {
                        handler(response)
                    }
                }
            } catch (error) {
                console.error('응답 파싱 실패:', error, 'Line:', line)
            }
        }
    }
}

/**
 * OPTIONS 요청 처리 (CORS)
 */
export async function OPTIONS(request: NextRequest) {
    return new NextResponse(null, {
        status: 200,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        }
    })
}
