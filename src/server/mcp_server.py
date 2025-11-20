#!/usr/bin/env python3

import json
import sys
import time
import threading
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, asdict
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler, ThreadingHTTPServer
import queue

"""
MCP 서버 구현 (Model Context Protocol)
지원 통신 방식:
1. STDIO : 표준 입출력 (터미널 입출력)
2. SSE : 서버에서 클라이언트로 이벤트 스트리밍
3. Streamable HTTP : HTTP 청크 기반 스트리밍
"""

# ================================
#  JSON-RPC 요청/응답 구조 정의
# ================================
@dataclass
class JsonRpcRequest:
    """클라이언트가 서버로 보내는 요청 데이터 구조"""
    jsonrpc: str = "2.0"        # JSON-RPC 버전
    id: Optional[str | int] = None   # 요청 식별 ID
    method: str = ""             # 호출 메서드 이름 (예: initialize, echo)
    params: Optional[Dict[str, Any]] = None   # 추가 파라미터

@dataclass
class JsonRpcResponse:
    """서버가 클라이언트로 보내는 응답 데이터 구조"""
    jsonrpc: str = "2.0"
    id: Optional[str | int] = None
    result: Optional[Dict[str, Any]] = None  # 정상 결과
    error: Optional[Dict[str, Any]] = None   # 오류 발생 시 내용

# ================================
# STDIO 기반 MCP 서버
# ================================
class StdioMcpHandler:
    """터미널/표준입출력(STDIO) 방식 MCP 서버"""

    def __init__(self):
        self.initialized = False

    """STDIO 루프 시작: 입력을 기다리면서 요청 처리"""
    def run(self):
        print("MCP Stdio 서버 시작. 입력 대기 중...", file=sys.stderr)

        for line in sys.stdin:
            try:
                # 입력 문자열(JSON) → Python 객체 변환
                data = json.loads(line.strip())
                request = JsonRpcRequest(**data)
                response = self.handle_request(request)

                # 처리 결과를 stdout에 JSON 문자열로 전송
                print(json.dumps(asdict(response)))
                sys.stdout.flush()
            except json.JSONDecodeError as e:
                # JSON 파싱 에러 처리
                error_response = JsonRpcResponse(
                    error={
                        "code": -32700,
                        "message": f"Parse error: {str(e)}"
                    }
                )
                print(json.dumps(asdict(error_response)))
                sys.stdout.flush()
            except Exception as e:
                # 기타 내부 서버 오류 처리
                error_response = JsonRpcResponse(
                    error={
                        "code": -32603,
                        "message": f"Internal error: {str(e)}"
                    }
                )
                print(json.dumps(asdict(error_response)))
                sys.stdout.flush()

    """요청을 처리하고 JsonRpcResponse 객체를 반환"""
    def handle_request(self, request: JsonRpcRequest) -> JsonRpcResponse:
        if request.method == "initialize":
            # 초기화 요청 처리
            return JsonRpcResponse(
                id=request.id,
                result={
                    "protocolVersion": "2025-06-18",
                    "capabilities": {
                        "stdio": True
                    },
                    "serverInfo": {
                        "name": "mcp-stdio-server",
                        "version": "1.0.0"
                    }
                }
            )
        elif request.method == "echo":
            # echo 요청 처리 (받은 메시지를 그대로 반환)
            return JsonRpcResponse(
                id=request.id,
                result={
                    "message": request.params.get("message", "") if request.params else "",
                    "timestamp": datetime.now().isoformat()
                }
            )
        else:
            # 지원하지 않는 메서드
            return JsonRpcResponse(
                id=request.id,
                error={
                    "code": -32601,
                    "message": f"메서드 없음: {request.method}"
                }
            )

# ================================
# SSE(Server-Sent Events) 기반 MCP 서버
# ================================
class SSEMcpHandler(BaseHTTPRequestHandler):
    clients: Dict[str, queue.Queue] = {}      # 연결된 클라이언트 큐 (client_id -> queue)
    pending_responses: Dict[str, JsonRpcResponse] = {}  # 대기 중인 응답 (request_id -> response)
    broadcast_thread = None  # 자동 메시지 전송 스레드

    def do_OPTIONS(self):
        """CORS 사전 요청 처리"""
        print(f"OPTIONS 요청 수신: {self.path}")
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_POST(self):
        """POST /messages 요청 처리 - 즉시 JSON-RPC 응답 반환"""
        print(f"POST 요청 수신: {self.path}")

        # /messages 경로만 허용
        if self.path != "/messages":
            self.send_response(404)
            self.end_headers()
            return

        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)

        try:
            # 요청 파싱
            data = json.loads(post_data.decode('utf-8'))
            request = JsonRpcRequest(**data)
            print(f"요청 파싱 성공: {request.method}")

            # 응답 생성
            response = self.create_response(request)

            # POST 응답으로 즉시 반환
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            response_json = json.dumps(asdict(response))
            self.wfile.write(response_json.encode('utf-8'))
            self.wfile.flush()

            print(f"POST 응답 전송 완료: {response.result if response.result else response.error}")

        except Exception as e:
            # 에러 발생 시 400 응답
            self.send_response(400)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(str(e).encode('utf-8'))
            self.wfile.flush()

    def create_response(self, request: JsonRpcRequest) -> JsonRpcResponse:
        """요청에 대한 응답 생성"""
        # ================================
        # 1. MCP 초기화
        # ================================
        if request.method == "initialize":
            return JsonRpcResponse(
                id=request.id,
                result={
                    "protocolVersion": "2025-06-18",
                    "capabilities": {
                        "sse": True
                    },
                    "serverInfo": {
                        "name": "mcp-sse-server",
                        "version": "1.0.0"
                    }
                }
            )

        # ================================
        # 2. Echo 요청
        # ================================
        elif request.method == "echo":
            return JsonRpcResponse(
                id=request.id,
                result={
                    "message": request.params.get("message", "") if request.params else "",
                    "timestamp": datetime.now().isoformat()
                }
            )

        # ================================
        # 3. 리소스 목록
        # ================================
        elif request.method == "resources/list":
            return JsonRpcResponse(
                id=request.id,
                result={
                    "resources": []
                }
            )

        else:
            # 지원하지 않는 메서드
            return JsonRpcResponse(
                id=request.id,
                error={
                    "code": -32601,
                    "message": f"Method not found: {request.method}"
                }
            )

    def broadcast_to_clients(self, response: JsonRpcResponse):
        """모든 연결된 클라이언트에 응답 전송"""
        for client_queue in SSEMcpHandler.clients.values():
            try:
                client_queue.put(response)
            except Exception:
                pass

    @staticmethod
    def auto_broadcast_worker():
        """1초마다 자동으로 모든 클라이언트에 메시지 전송"""
        counter = 0
        while True:
            time.sleep(1)
            counter += 1

            # 연결된 클라이언트가 있을 때만 메시지 전송
            if SSEMcpHandler.clients:
                auto_message = JsonRpcResponse(
                    jsonrpc="2.0",
                    result={
                        "type": "auto_notification",
                        "message": f"자동 메시지 #{counter}",
                        "timestamp": datetime.now().isoformat()
                    }
                )

                print(f"[자동 브로드캐스트] 메시지 #{counter} 전송 중... (연결된 클라이언트: {len(SSEMcpHandler.clients)})")

                for client_queue in list(SSEMcpHandler.clients.values()):
                    try:
                        client_queue.put(auto_message)
                    except Exception as e:
                        print(f"[자동 브로드캐스트] 전송 실패: {e}")

    # ================================
    # GET /sse: SSE 연결 수립 (MCP 공식 표준)
    # ================================
    def do_GET(self):
        print("헬로")
        if self.path != "/sse":
            self.send_response(404)
            self.end_headers()
            return

        # SSE 헤더 설정
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'keep-alive')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

        # 클라이언트 ID 생성 및 큐 등록
        import uuid
        client_id = str(uuid.uuid4())
        client_queue = queue.Queue()
        SSEMcpHandler.clients[client_id] = client_queue

        print(f"SSE client connected: {client_id} (총 클라이언트: {len(SSEMcpHandler.clients)})")

        # 첫 번째 클라이언트가 연결되면 자동 브로드캐스트 스레드 시작
        if len(SSEMcpHandler.clients) == 1:
            if not SSEMcpHandler.broadcast_thread or not SSEMcpHandler.broadcast_thread.is_alive():
                SSEMcpHandler.broadcast_thread = threading.Thread(
                    target=SSEMcpHandler.auto_broadcast_worker,
                    daemon=True
                )
                SSEMcpHandler.broadcast_thread.start()
                print("✓ 자동 브로드캐스트 스레드 시작 (1초마다 자동 메시지 전송)")

        # 클라이언트에 메시지 지속 전송
        try:
            while True:
                message = client_queue.get()
                data = json.dumps(asdict(message))
                sse_message = f"data: {data}\n\n"
                self.wfile.write(sse_message.encode('utf-8'))
                self.wfile.flush()
        except Exception as e:
            print(f"SSE client disconnected: {client_id}, error: {e}")
        finally:
            # 연결 종료 시 큐 제거
            if client_id in SSEMcpHandler.clients:
                del SSEMcpHandler.clients[client_id]
                print(f"SSE 클라이언트 제거됨: {client_id} (남은 클라이언트: {len(SSEMcpHandler.clients)})")

# ================================
# Streamable HTTP 기반 MCP 서버
# ================================
class StreamableHttpMcpHandler(BaseHTTPRequestHandler):
    clients: List[queue.Queue] = []
    notification_thread = None

    """CORS 사전 요청 처리"""
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    """POST 요청 처리 (Chunked 전송)"""
    def do_POST(self):
        # 요청 본문 읽기
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)

        try:
            # 요청 파싱
            data = json.loads(post_data.decode('utf-8'))
            request = JsonRpcRequest(**data)

            # 요청 메서드 처리
            if request.method == "initialize":
                # 단일 응답: 일반 JSON (chunked 아님)
                response = JsonRpcResponse(
                    id=request.id,
                    result={
                        "protocolVersion": "2025-06-18",
                        "capabilities": {
                            "streamableHttp": True,
                            "notifications": True
                        },
                        "serverInfo": {
                            "name": "mcp-streamable-http-server",
                            "version": "1.0.0"
                        }
                    }
                )
                # 일반 JSON 응답
                response_json = json.dumps(asdict(response))
                response_bytes = response_json.encode('utf-8')

                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)
                self.wfile.flush()

            elif request.method == "echo":
                # 단일 응답: 일반 JSON (chunked 아님)
                response = JsonRpcResponse(
                    id=request.id,
                    result={
                        "message": request.params.get("message", "") if request.params else "",
                        "timestamp": datetime.now().isoformat()
                    }
                )
                # 일반 JSON 응답
                response_json = json.dumps(asdict(response))
                response_bytes = response_json.encode('utf-8')

                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)
                self.wfile.flush()

            elif request.method == "stream":
                # 스트리밍 응답: Chunked Transfer Encoding
                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Transfer-Encoding', 'chunked')
                self.end_headers()
                # Stream 응답
                for i in range(5):
                    response = JsonRpcResponse(
                        id=request.id,
                        result={
                            "value": i + 1,
                            "timestamp": datetime.now().isoformat()
                        }
                    )
                    self.send_chunk(response)
                    time.sleep(0.5)

            elif request.method == "startNotifications":
                # 스트리밍 응답: Chunked Transfer Encoding
                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Transfer-Encoding', 'chunked')
                self.end_headers()

                # 알림 시작 요청 처리
                if not StreamableHttpMcpHandler.notification_thread or not StreamableHttpMcpHandler.notification_thread.is_alive():
                    # 알림 스레드가 없으면 새로 시작
                    StreamableHttpMcpHandler.notification_thread = threading.Thread(target=self.notification_worker)
                    StreamableHttpMcpHandler.notification_thread.daemon = True
                    StreamableHttpMcpHandler.notification_thread.start()

                # 클라이언트 큐 등록
                client_queue = queue.Queue()
                StreamableHttpMcpHandler.clients.append(client_queue)

                # 알림 시작 응답
                response = JsonRpcResponse(
                    id=request.id,
                    result={
                        "status": "started",
                        "message": "Notifications will be sent every 5 seconds"
                    }
                )
                self.send_chunk(response)

                # 알림 전송
                try:
                    for _ in range(12):
                        notification = client_queue.get(timeout=30)
                        self.send_chunk(notification)
                except:
                    StreamableHttpMcpHandler.clients.remove(client_queue)

                # 청크 전송 종료
                self.wfile.write(b"0\r\n\r\n")
                self.wfile.flush()
            else:
                # 지원하지 않는 메서드 응답
                response = JsonRpcResponse(
                    id=request.id,
                    error={
                        "code": -32601,
                        "message": f"Method not found: {request.method}"
                    }
                )
                self.send_chunk(response)

            # 청크 전송 종료
            self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()

        except Exception as e:
            # 서버 내부 오류 응답
            error_response = JsonRpcResponse(
                error={
                    "code": -32603,
                    "message": f"Internal error: {str(e)}"
                }
            )
            self.send_chunk(error_response)

            # 청크 전송 종료
            self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()

    """HTTP 단일 전송"""
    def send_json(self, response: JsonRpcResponse):
        data = json.dumps(asdict(response))
        self.wfile.write(data.encode('utf-8'))
        self.wfile.flush()

    """HTTP 청크 전송"""
    def send_chunk(self, response: JsonRpcResponse):
        data = json.dumps(asdict(response)) + "\n"
        chunk = f"{len(data):X}\r\n{data}\r\n"  # 청크 길이 (16진수) + 데이터 + CRLF
        self.wfile.write(chunk.encode('utf-8'))
        self.wfile.flush()

    """ 주기적 알림 전송 스레드 """
    @staticmethod
    def notification_worker():
        while True:
            time.sleep(5)
            notification = JsonRpcResponse(
                jsonrpc="2.0",
                result={
                    "type": "notification",
                    "message": f"Server notification at {datetime.now().isoformat()}",
                    "timestamp": datetime.now().isoformat()
                }
            )

            # 모든 연결된 클라이언트에 전송
            for client_queue in StreamableHttpMcpHandler.clients[:]:
                try:
                    client_queue.put(notification)
                except:
                    StreamableHttpMcpHandler.clients.remove(client_queue)

# ================================
# 메인 진입점
# ================================
def main():
    """
    명령행 인자에 따라 MCP 서버 실행
    python mcp_server.py [stdio|sse|http] [port]
    """
    if len(sys.argv) < 2:
        print("Usage: python mcp_server.py [stdio|sse|http] [port]")
        sys.exit(1)

    mode = sys.argv[1].lower()

    print("mode : ", mode)

    if mode == "stdio":
        print("STDIO MCP 서버 시작...", file=sys.stderr)
        handler = StdioMcpHandler()
        handler.run()

    elif mode == "sse":
        port = int(sys.argv[2]) if len(sys.argv) > 2 else 8001
        print(f"Starting MCP SSE Server on port {port}...")
        try:
            # ThreadingHTTPServer 사용 (SSE 연결이 블로킹되지 않도록)
            server = ThreadingHTTPServer(('localhost', port), SSEMcpHandler)
            print(f"✓ Server listening on http://localhost:{port}")
            print(f"✓ Using ThreadingHTTPServer (multi-threaded)")
            server.serve_forever()
        except OSError as e:
            print(f"✗ Failed to bind to port {port}: {e}")
            print(f"  Port may already be in use. Try: netstat -ano | findstr :{port}")
            sys.exit(1)

    elif mode == "http":
        port = int(sys.argv[2]) if len(sys.argv) > 2 else 8002
        print(f"Streamable HTTP MCP 서버 시작, 포트 {port}...", file=sys.stderr)
        server = HTTPServer(('localhost', port), StreamableHttpMcpHandler)
        server.serve_forever()

    else:
        print(f"Unknown mode: {mode}. Use 'stdio', 'sse', or 'http'")
        sys.exit(1)


if __name__ == "__main__":
    main()