/**
 * JSON-RPC 2.0 타입 정의
 * MCP(Model Context Protocol)에서 사용하는 공통 타입들
 */

/**
 * JSON-RPC 요청 객체
 */
export interface JsonRpcRequest {
    jsonrpc: "2.0"; // JSON-RPC 버전
    id: string | number; // 요청 ID
    method: string; // 호출 메서드 이름
    params?: {
        [key: string]: unknown;
    };
}

/**
 * JSON-RPC 응답 객체
 */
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

/**
 * JSON-RPC 알림 객체 (id가 없는 단방향 메시지)
 */
export interface JsonRpcNotification {
    jsonrpc: "2.0";
    method: string;
    params?: {
        [key: string]: unknown;
    };
}

/**
 * JSON-RPC 에러 코드 상수
 */
export const JSON_RPC_ERROR_CODES = {
    PARSE_ERROR: -32700,
    INVALID_REQUEST: -32600,
    METHOD_NOT_FOUND: -32601,
    INVALID_PARAMS: -32602,
    INTERNAL_ERROR: -32603,
    // 서버 정의 에러 코드 범위: -32000 to -32099
    SERVER_ERROR_START: -32099,
    SERVER_ERROR_END: -32000,
} as const;

export type JsonRpcErrorCode = typeof JSON_RPC_ERROR_CODES[keyof typeof JSON_RPC_ERROR_CODES];