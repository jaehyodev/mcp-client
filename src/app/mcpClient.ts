import { send } from "process";

// MCP 요청 객체
export interface JsonRpcRequest {
    jsonrpc: "2.0"; // JSON-RPC 버전
    id: string | number; // 요청 ID
    method: string; // 호출 메서드 이름
    params?: {
        [key: string]: unknown;
    };
}

// MCP 응답 객체
export interface JsonRpcResponse {
    jsonrpc: "2.0"; // JSON-RPC 버전
    id: string | number; // 요청 ID
    result?: {
        [key: string]: unknown; // 결과 데이터
    };
    error?: {
        // 에러 정보
        code: number; // 에러 코드
        message: string; // 에러 메시지
        data?: unknown; // 추가 에러 데이터
    };
}

const MCP_ENDPOINT = process.env.NEXT_PUBLIC_MCP_ENDPOINT || "/mcp"; // MCP 서버 엔드포인트

// MCP 초기화 요청 객체
const initializeRequest: JsonRpcRequest = {
    jsonrpc: "2.0",
    id: "init-1",
    method: "initialize",
    params: {
        protocolVersion: "2025-06-18",
        capabilities: {
            streamableHttp: true,
            sse: true,
        },
        clientInfo: {
            name: "my-client",
            version: "1.0.0",
        },
    },
};

/** MCP 초기화 요청 보내기 */
export async function initializeMcpRequest(): Promise<JsonRpcResponse> {
    return await sendMcpRequest(initializeRequest).then(
        (responses) => responses[0]
    );
}

/** MCP 요청 보내기 (Streamable HTTP + SSE 지원) */
export async function sendMcpRequest(
    request: JsonRpcRequest
): Promise<JsonRpcResponse[]> {
    const response = await fetch(MCP_ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(request), // 요청 본문에 JSON-RPC 요청 객체를 직렬화하여 포함
    });

    if (!response.body) {
        throw new Error("No response body");
    }

    const contentType = response.headers.get("Content-Type") || "";
    const messages: JsonRpcResponse[] = [];

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    // SSE 응답 처리
    const isSSE = contentType.includes("text/event-stream");

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        if (isSSE) {
            // SSE 청크 분리 (각 chunk는 \n\n으로 구분)
            let parts = buffer.split("\n\n");
            for (let i = 0; i < parts.length - 1; i++) {
                const chunk = parts[i].replace(/^data: /, "");
                if (chunk.trim()) {
                    try {
                        const obj: JsonRpcResponse = JSON.parse(chunk);
                        messages.push(obj);
                    } catch (e) {
                        console.error("Failed to parse SSE chunk:", e);
                    }
                }
            }
            buffer = parts[parts.length - 1];
        } else {
            // Streamable HTTP chunked JSON 처리 (\n 단위)
            let lines = buffer.split("\n");
            buffer = lines.pop()!;
            for (const line of lines) {
                if (line.trim()) {
                    try {
                        const obj: JsonRpcResponse = JSON.parse(line);
                        messages.push(obj);
                    } catch (e) {
                        console.error("Failed to parse chunk:", e);
                    }
                }
            }
        }
    }

    // 마지막 남은 버퍼 처리
    if (buffer.trim()) {
        try {
            const obj: JsonRpcResponse = JSON.parse(buffer);
            messages.push(obj);
        } catch (e) {
            console.error("Failed to parse last chunk:", e);
        }
    }

    return messages; // 모든 청크를 배열로 반환
}
