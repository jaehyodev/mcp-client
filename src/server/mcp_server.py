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
3. Streamable HTTP : HTTP 기반 스트리밍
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
                    "protocolVersion": "2024-11-05",
                    "capabilities": {
                    "logging": {},
                    "prompts": {
                        "listChanged": True
                    },
                    "resources": {
                        "subscribe": True,
                        "listChanged": True
                    },
                    "tools": {
                        "listChanged": True
                    },
                    "tasks": {
                        "list": {},
                        "cancel": {},
                        "requests": {
                            "tools": {
                                "call": {}
                            }
                        }
                    }
                    },
                    "serverInfo": {
                    "name": "ExampleServer",
                    "title": "Example Server Display Name",
                    "version": "1.0.0",
                    "description": "An example MCP server providing tools and resources",
                    "icons": [
                        {
                        "src": "https://example.com/server-icon.svg",
                        "mimeType": "image/svg+xml",
                        "sizes": ["any"]
                        }
                    ],
                    "websiteUrl": "https://example.com/server"
                    },
                    "instructions": "Optional instructions for the client"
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
# Streamable HTTP 기반 MCP 서버 (MCP 2025-03-26 표준)
# POST → application/json 또는 text/event-stream
# GET → text/event-stream (선택적)
# ================================
class StreamableHttpMcpHandler(BaseHTTPRequestHandler):
    # GET SSE 연결용 클라이언트 관리
    get_clients: Dict[str, queue.Queue] = {}
    broadcast_thread = None  # 자동 메시지 전송 스레드

    @staticmethod
    def auto_broadcast_worker():
        """1초마다 자동으로 모든 GET SSE 클라이언트에 메시지 전송"""
        counter = 0
        while True:
            time.sleep(1)
            counter += 1

            # 연결된 클라이언트가 있을 때만 메시지 전송
            if StreamableHttpMcpHandler.get_clients:
                auto_message = JsonRpcResponse(
                    jsonrpc="2.0",
                    result={
                        "type": "auto_notification",
                        "message": f"자동 메시지 #{counter}",
                        "timestamp": datetime.now().isoformat()
                    }
                )

                print(f"[Streamable HTTP 자동 브로드캐스트] 메시지 #{counter} 전송 중... (연결된 클라이언트: {len(StreamableHttpMcpHandler.get_clients)})")

                for client_queue in list(StreamableHttpMcpHandler.get_clients.values()):
                    try:
                        client_queue.put(auto_message)
                    except Exception as e:
                        print(f"[Streamable HTTP 자동 브로드캐스트] 전송 실패: {e}")

    def do_OPTIONS(self):
        """CORS 사전 요청 처리"""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Accept')
        self.end_headers()

    def do_POST(self):
        """POST 요청 처리 - application/json 또는 text/event-stream 응답"""
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)

        try:
            # 요청 파싱
            data = json.loads(post_data.decode('utf-8'))
            request = JsonRpcRequest(**data)
            print(f"[Streamable HTTP] POST 요청: {request.method}")

            # ================================
            # 1. Initialize - 단일 JSON 응답
            # ================================
            if request.method == "initialize":
                response = JsonRpcResponse(
                    id=request.id,
                    result={
                        "protocolVersion": "2025-06-18",
                        "capabilities": {
                            "streamableHttp": True
                        },
                        "serverInfo": {
                            "name": "mcp-streamable-http-server",
                            "version": "1.0.0"
                        }
                    }
                )
                # application/json 응답
                response_json = json.dumps(asdict(response))
                response_bytes = response_json.encode('utf-8')

                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)
                self.wfile.flush()
                print(f"[Streamable HTTP] Initialize 응답 전송 완료")

            # ================================
            # 2. Echo - 단일 JSON 응답
            # ================================
            elif request.method == "echo":
                response = JsonRpcResponse(
                    id=request.id,
                    result={
                        "message": request.params.get("message", "") if request.params else "",
                        "timestamp": datetime.now().isoformat()
                    }
                )
                # application/json 응답
                response_json = json.dumps(asdict(response))
                response_bytes = response_json.encode('utf-8')

                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)
                self.wfile.flush()
                print(f"[Streamable HTTP] Echo 응답 전송 완료")

            # ================================
            # 3. Stream - SSE 스트림 응답 (MCP 표준)
            # POST 요청이지만 text/event-stream으로 응답
            # ================================
            elif request.method == "stream":
                # SSE 스트림 응답
                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'text/event-stream')
                self.send_header('Cache-Control', 'no-cache')
                self.send_header('Connection', 'keep-alive')
                self.end_headers()

                print(f"[Streamable HTTP] Stream 시작 (5개 메시지)")

                # 5개의 메시지를 SSE 형식으로 전송
                for i in range(5):
                    response = JsonRpcResponse(
                        id=request.id,
                        result={
                            "value": i + 1,
                            "timestamp": datetime.now().isoformat()
                        }
                    )
                    # SSE 형식: data: {json}\n\n
                    sse_message = f"data: {json.dumps(asdict(response))}\n\n"
                    self.wfile.write(sse_message.encode('utf-8'))
                    self.wfile.flush()
                    print(f"[Streamable HTTP] Stream 메시지 {i+1}/5 전송")
                    time.sleep(0.5)

                print(f"[Streamable HTTP] Stream 완료")

            else:
                # 지원하지 않는 메서드
                response = JsonRpcResponse(
                    id=request.id,
                    error={
                        "code": -32601,
                        "message": f"Method not found: {request.method}"
                    }
                )
                response_json = json.dumps(asdict(response))
                response_bytes = response_json.encode('utf-8')

                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)
                self.wfile.flush()

        except Exception as e:
            print(f"[Streamable HTTP] 오류: {e}")
            # 에러 응답
            error_response = JsonRpcResponse(
                error={
                    "code": -32603,
                    "message": f"Internal error: {str(e)}"
                }
            )
            response_json = json.dumps(asdict(error_response))
            response_bytes = response_json.encode('utf-8')

            self.send_response(500)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(response_bytes)))
            self.end_headers()
            self.wfile.write(response_bytes)
            self.wfile.flush()

    def do_GET(self):
        """GET 요청 처리 - text/event-stream (장기 SSE 연결)"""
        print(f"[Streamable HTTP] GET 요청 수신")

        # SSE 스트림 시작
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'keep-alive')
        self.end_headers()

        # 클라이언트 ID 생성 및 큐 등록
        import uuid
        client_id = str(uuid.uuid4())
        client_queue = queue.Queue()
        StreamableHttpMcpHandler.get_clients[client_id] = client_queue

        print(f"[Streamable HTTP] GET SSE 클라이언트 연결: {client_id}")

        # 첫 번째 클라이언트가 연결되면 자동 브로드캐스트 스레드 시작
        if len(StreamableHttpMcpHandler.get_clients) == 1:
            if not StreamableHttpMcpHandler.broadcast_thread or not StreamableHttpMcpHandler.broadcast_thread.is_alive():
                StreamableHttpMcpHandler.broadcast_thread = threading.Thread(
                    target=StreamableHttpMcpHandler.auto_broadcast_worker,
                    daemon=True
                )
                StreamableHttpMcpHandler.broadcast_thread.start()
                print("✓ [Streamable HTTP] 자동 브로드캐스트 스레드 시작 (1초마다 자동 메시지 전송)")

        # 연결 확인 메시지 전송
        welcome_msg = JsonRpcResponse(
            jsonrpc="2.0",
            result={
                "type": "connection_established",
                "message": "GET SSE 연결 성공",
                "client_id": client_id,
                "timestamp": datetime.now().isoformat()
            }
        )
        sse_message = f"data: {json.dumps(asdict(welcome_msg))}\n\n"
        self.wfile.write(sse_message.encode('utf-8'))
        self.wfile.flush()

        # 메시지 수신 대기 (장기 연결)
        try:
            while True:
                # 큐에서 메시지 대기 (타임아웃 30초)
                try:
                    message = client_queue.get(timeout=30)
                    sse_message = f"data: {json.dumps(asdict(message))}\n\n"
                    self.wfile.write(sse_message.encode('utf-8'))
                    self.wfile.flush()
                    print(f"[Streamable HTTP] GET SSE 메시지 전송: {client_id}")
                except queue.Empty:
                    # 타임아웃 시 keep-alive 메시지 전송
                    keepalive = ":keepalive\n\n"
                    self.wfile.write(keepalive.encode('utf-8'))
                    self.wfile.flush()
        except Exception as e:
            print(f"[Streamable HTTP] GET SSE 클라이언트 연결 종료: {client_id}, {e}")
        finally:
            # 연결 종료 시 큐 제거
            if client_id in StreamableHttpMcpHandler.get_clients:
                del StreamableHttpMcpHandler.get_clients[client_id]
                print(f"[Streamable HTTP] GET SSE 클라이언트 제거: {client_id}")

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
        try:
            # ThreadingHTTPServer 사용 (GET SSE 연결이 블로킹되지 않도록)
            server = ThreadingHTTPServer(('localhost', port), StreamableHttpMcpHandler)
            print(f"✓ Server listening on http://localhost:{port}")
            print(f"✓ Using ThreadingHTTPServer (multi-threaded)")
            server.serve_forever()
        except OSError as e:
            print(f"✗ Failed to bind to port {port}: {e}")
            print(f"  Port may already be in use. Try: netstat -ano | findstr :{port}")
            sys.exit(1)

    else:
        print(f"Unknown mode: {mode}. Use 'stdio', 'sse', or 'http'")
        sys.exit(1)


if __name__ == "__main__":
    main()