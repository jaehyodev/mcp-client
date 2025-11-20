import { spawn, ChildProcess } from "child_process";
import { v4 as uuidv4 } from "uuid";
import { JsonRpcRequest, JsonRpcResponse } from "./types/jsonrpc";

/**
 * MCP Stdio 클라이언트
 */

export class McpStdioClient {
    private process: ChildProcess | null = null;
    private responseHandlers: Map<
        string | number,
        (response: JsonRpcResponse) => void
    > = new Map();
    private buffer = "";

    constructor(private pythonPath: string = "python") {}

    /**
     * stdio 서버 프로세스 시작
     */
    async connect(): Promise<void> {
        return new Promise((resolve, reject) => {
            try {
                // Python MCP 서버를 stdio 모드로 생성
                this.process = spawn(
                    this.pythonPath, // 실행할 명령어
                    ["src/server/mcp_server.py", "stdio"], // Python에 전달할 명령 인자
                    {
                        stdio: ["pipe", "pipe", "pipe"], // stdin(부모->자식), stdout(자식->부모), stderr(자식 에러 메시지 수신)을 파이프로 연결
                        shell: false, // 명령어를 셸 사용 없이 직접 실행
                    }
                );

                if (!this.process.stdout || !this.process.stdin) {
                    throw new Error("stdio 파이프 생성 실패");
                }

                // stdout 데이터 처리
                this.process.stdout.on("data", (data: Buffer) => {
                    this.buffer += data.toString();
                    this.processBuffer();
                });

                // stderr 로깅
                this.process.stderr?.on("data", (data: Buffer) => {
                    console.error("[Stdio 서버]:", data.toString());
                });

                // 프로세스 오류 처리
                this.process.on("error", (error) => {
                    console.error("Stdio 프로세스 오류:", error);
                    reject(error);
                });

                // 프로세스 종료 처리
                this.process.on("exit", (code) => {
                    console.log("Stdio 프로세스 종료 코드:", code);
                });

                // 프로세스 시작을 위한 대기 시간
                setTimeout(() => resolve(), 100);
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * 버퍼 데이터를 처리하여 완전한 JSON 응답 추출
     */
    private processBuffer(): void {
        const lines = this.buffer.split("\n");
        this.buffer = lines.pop() || ""; // 불완전한 라인은 버퍼에 유지

        for (const line of lines) {
            if (line.trim()) {
                try {
                    const response: JsonRpcResponse = JSON.parse(line);

                    // 응답 핸들러 찾아서 실행
                    if (response.id && this.responseHandlers.has(response.id)) {
                        const handler = this.responseHandlers.get(response.id);
                        if (handler) {
                            handler(response);
                            this.responseHandlers.delete(response.id);
                        }
                    }
                } catch (error) {
                    console.error("응답 파싱 실패:", error, "라인:", line);
                }
            }
        }
    }

    /**
     * stdio 서버에 요청 전송
     */
    async sendRequest(method: string, params?: any): Promise<JsonRpcResponse> {
        return new Promise((resolve, reject) => {
            if (!this.process || !this.process.stdin) {
                reject(new Error("Stdio 프로세스가 연결되지 않음"));
                return;
            }

            const id = uuidv4();
            const request: JsonRpcRequest = {
                jsonrpc: "2.0",
                id,
                method,
                params,
            };

            // 응답 핸들러 설정
            this.responseHandlers.set(id, (response) => {
                if (response.error) {
                    reject(new Error(response.error.message));
                } else {
                    resolve(response);
                }
            });

            // 요청 전송
            this.process.stdin.write(JSON.stringify(request) + "\n");

            // 10초 타임아웃
            setTimeout(() => {
                if (this.responseHandlers.has(id)) {
                    this.responseHandlers.delete(id);
                    reject(new Error("요청 시간 초과"));
                }
            }, 10000);
        });
    }

    /**
     * MCP 초기화 요청 보내기
     */
    async initialize(): Promise<JsonRpcResponse> {
        return this.sendRequest("initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {
                stdio: true,
            },
            clientInfo: {
                name: "mcp-stdio-client",
                version: "1.0.0",
            },
        });
    }

    /**
     * Echo 요청 보내기
     */
    async echo(message: string): Promise<JsonRpcResponse> {
        return this.sendRequest("echo", { message });
    }

    /**
     * stdio 서버 연결 종료
     */
    disconnect(): void {
        if (this.process) {
            this.process.kill();
            this.process = null;
        }
        this.responseHandlers.clear();
        this.buffer = "";
    }
}

// React 컴포넌트에서 사용하기 위한 export
export const createStdioClient = () => new McpStdioClient();
