# MCP (Model Context Protocol) 아키텍처 가이드

## 목차
1. [MCP 프로토콜 개요](#1-mcp-프로토콜-개요)
2. [JSON-RPC 2.0 스펙](#2-json-rpc-20-스펙)
3. [전송 방식별 이론과 구현](#3-전송-방식별-이론과-구현)
4. [파일 구조와 역할](#4-파일-구조와-역할)
5. [데이터 플로우](#5-데이터-플로우)
6. [핵심 설계 패턴](#6-핵심-설계-패턴)

---

## 1. MCP 프로토콜 개요

### 1.1 MCP란?

**MCP (Model Context Protocol)**는 AI 모델과 클라이언트 간의 표준화된 통신 프로토콜입니다. JSON-RPC 2.0 기반으로 설계되어 다양한 전송 방식(Transport)을 지원합니다.

### 1.2 핵심 개념

```
┌─────────────┐                    ┌─────────────┐
│   Client    │ ←─── Transport ───→│   Server    │
│  (Browser)  │                    │  (Python)   │
└─────────────┘                    └─────────────┘
       │                                  │
       └── JSON-RPC Request/Response ────┘
```

**주요 특징:**
- **표준화**: JSON-RPC 2.0 메시지 포맷
- **다중 전송**: Stdio, SSE, HTTP 등 다양한 전송 방식
- **양방향**: 요청-응답, 알림, 스트리밍 모두 지원

---

## 2. JSON-RPC 2.0 스펙

### 2.1 요청 메시지 (Request)

```typescript
interface JsonRpcRequest {
    jsonrpc: "2.0";           // 프로토콜 버전 (고정)
    id: string | number;      // 요청 식별자 (응답 매칭용)
    method: string;           // 호출할 메서드 이름
    params?: {                // 메서드 파라미터 (선택)
        [key: string]: unknown;
    };
}
```

**예시:**
```json
{
  "jsonrpc": "2.0",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-06-18",
    "capabilities": {
      "sse": true
    }
  }
}
```

### 2.2 응답 메시지 (Response)

```typescript
interface JsonRpcResponse {
    jsonrpc: "2.0";
    id: string | number;      // 요청과 동일한 ID
    result?: {                // 성공 시 결과
        [key: string]: unknown;
    };
    error?: {                 // 실패 시 에러
        code: number;         // 에러 코드 (표준)
        message: string;      // 에러 메시지
        data?: unknown;       // 추가 정보
    };
}
```

**성공 응답:**
```json
{
  "jsonrpc": "2.0",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "result": {
    "protocolVersion": "2025-06-18",
    "serverInfo": {
      "name": "mcp-server",
      "version": "1.0.0"
    }
  }
}
```

**에러 응답:**
```json
{
  "jsonrpc": "2.0",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "error": {
    "code": -32601,
    "message": "Method not found"
  }
}
```

### 2.3 표준 에러 코드

| 코드 | 의미 | 설명 |
|------|------|------|
| -32700 | Parse error | JSON 파싱 실패 |
| -32600 | Invalid Request | 요청 형식 오류 |
| -32601 | Method not found | 메서드 없음 |
| -32602 | Invalid params | 파라미터 오류 |
| -32603 | Internal error | 서버 내부 오류 |

---

## 3. 전송 방식별 이론과 구현

### 3.1 Stdio (Standard Input/Output)

#### 📚 이론

**개념:**
- 프로세스 간 통신(IPC)의 가장 기본적인 방식
- stdin(표준 입력)과 stdout(표준 출력) 파이프를 사용
- 부모-자식 프로세스 간 단방향 파이프 2개로 양방향 통신 구현

**통신 구조:**
```
Parent Process (Node.js)          Child Process (Python)
┌─────────────────┐              ┌─────────────────┐
│                 │──── stdin ───→│                 │
│   Client Code   │              │  MCP Server     │
│                 │←─── stdout ──│                 │
└─────────────────┘              └─────────────────┘
                    stderr (로그)
```

**특징:**
- ✅ **경량**: 네트워크 오버헤드 없음
- ✅ **보안**: 로컬 프로세스 간 통신
- ❌ **브라우저 불가**: Node.js 환경에서만 동작
- ❌ **단방향**: 클라이언트 요청 없이 서버가 메시지 전송 불가

**제한 이유:**
stdin/stdout은 **동기적 파이프**입니다. 자식 프로세스(서버)는 stdin으로 데이터가 들어올 때만 읽을 수 있고, stdout으로 응답을 보낼 수 있습니다. 서버가 클라이언트의 요청 없이 자발적으로 stdout에 쓰는 것은 가능하지만, **클라이언트가 요청을 보내기 전까지 대기 상태**이므로 실시간 알림이나 스트리밍이 구조적으로 불가능합니다.

#### 💻 구현

**1. 서버 사이드 - Next.js API Route**

파일: `src/app/api/stdio/route.ts`

```typescript
// 브라우저는 직접 stdio를 사용할 수 없으므로
// Next.js API Route가 중간 프록시 역할
export async function POST(request: NextRequest) {
    const body = await request.json()
    const {action, connectionId, data} = body

    switch (action) {
        case 'connect':
            // Python 프로세스 생성
            const pyProcess = spawn('python', ['src/server/mcp_server.py', 'stdio'], {
                stdio: ['pipe', 'pipe', 'pipe']
            })
            processes.set(connectionId, {process: pyProcess, ...})
            return NextResponse.json({connectionId})

        case 'request':
            // stdin으로 요청 전송
            connection.process.stdin.write(JSON.stringify(request) + '\n')
            // stdout으로 응답 수신 (processBuffer에서 처리)
            return response

        case 'disconnect':
            connection.process.kill()
    }
}
```

**핵심 메커니즘:**
1. **프로세스 생성**: `spawn()`으로 Python 서버 실행
2. **stdin 쓰기**: `process.stdin.write()`로 JSON-RPC 요청 전송
3. **stdout 읽기**: `process.stdout.on('data')`로 응답 수신
4. **버퍼 처리**: 불완전한 JSON을 위해 버퍼링 (`\n` 단위로 분리)

**2. 클라이언트 사이드 - 브라우저**

파일: `src/app/mcpClientStdioBrowser.ts`

```typescript
export class McpStdioBrowserClient {
    private connectionId: string | null = null

    async connect(): Promise<void> {
        // API Route를 통해 stdio 연결 생성
        const response = await fetch('/api/stdio', {
            method: 'POST',
            body: JSON.stringify({action: 'connect'})
        })
        const {connectionId} = await response.json()
        this.connectionId = connectionId
    }

    async sendRequest(method: string, params?: any): Promise<JsonRpcResponse> {
        // API Route로 요청 전달
        const response = await fetch('/api/stdio', {
            method: 'POST',
            body: JSON.stringify({
                action: 'request',
                connectionId: this.connectionId,
                data: {method, params}
            })
        })
        return await response.json()
    }
}
```

**흐름:**
```
Browser → Next.js API → Python Process
   ↓          ↓              ↓
 Fetch    stdin/stdout    MCP Server
   ↓          ↓              ↓
Response ← JSON-RPC ← stdout 응답
```

---

### 3.2 SSE (Server-Sent Events)

#### 📚 이론

**개념:**
- HTML5 표준 웹 API
- HTTP 연결을 **장기간 유지**하여 서버가 클라이언트에 **단방향 스트리밍**
- `text/event-stream` MIME 타입 사용

**통신 구조:**
```
Client                          Server
┌─────────────┐                ┌─────────────┐
│             │                │             │
│  EventSource│──── GET ──────→│  Handler    │
│             │                │             │
│             │←─── Event 1 ───│  (장기 연결) │
│             │←─── Event 2 ───│             │
│             │←─── Event 3 ───│             │
│             │                │             │
└─────────────┘                └─────────────┘
```

**SSE 메시지 포맷:**
```
data: {"jsonrpc":"2.0","id":1,"result":"hello"}\n\n
data: {"jsonrpc":"2.0","id":2,"result":"world"}\n\n
```
- `data:` 접두사 필수
- `\n\n` (빈 줄 2개)로 메시지 구분

**특징:**
- ✅ **단방향 스트리밍**: 서버 → 클라이언트
- ✅ **자동 재연결**: 연결 끊김 시 자동 재시도
- ✅ **브라우저 네이티브**: `EventSource` API 내장
- ❌ **단방향 한계**: 클라이언트 → 서버는 별도 POST 필요

**MCP에서의 활용:**
- **GET /sse**: 알림(notification) 전용 (서버 → 클라이언트)
- **POST /messages**: 요청-응답 (클라이언트 → 서버)

#### 💻 구현

**1. 서버 - Python**

파일: `src/server/mcp_server.py`

```python
def do_GET(self):
    if self.path == '/sse':
        # SSE 헤더 설정
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

        # 5초마다 알림 전송 (별도 스레드)
        def send_notifications():
            while True:
                notification = {
                    "jsonrpc": "2.0",
                    "method": "notification",
                    "params": {"time": datetime.now().isoformat()}
                }
                # SSE 포맷: data: <JSON>\n\n
                self.wfile.write(f"data: {json.dumps(notification)}\n\n".encode())
                self.wfile.flush()
                time.sleep(5)

        threading.Thread(target=send_notifications, daemon=True).start()
```

**2. 클라이언트 - 브라우저**

파일: `src/app/mcpClientSSE.ts`

```typescript
export class McpSSEClient {
    private eventSource: EventSource | null = null

    // GET /sse로 알림 구독
    connect(onMessage: (response: JsonRpcResponse) => void): void {
        this.eventSource = new EventSource('http://localhost:8001/sse')

        this.eventSource.onmessage = (event) => {
            const data = JSON.parse(event.data)
            onMessage(data)
        }

        // 자동 재연결
        this.eventSource.onerror = () => {
            console.error('SSE 연결 끊김, 재연결 중...')
        }
    }

    // POST /messages로 요청-응답
    async echo(message: string): Promise<JsonRpcResponse> {
        const response = await fetch('http://localhost:8001/messages', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: uuidv4(),
                method: "echo",
                params: {message}
            })
        })
        return await response.json()
    }
}
```

**통신 플로우:**
```
1. 알림 수신:
   Browser EventSource ← GET /sse (장기 연결) ← Python Thread (5초마다 전송)

2. 요청-응답:
   Browser fetch → POST /messages → Python Handler → Response
```

---

### 3.3 Streamable HTTP

#### 📚 이론

**개념:**
- **Chunked Transfer Encoding** 기반 HTTP 스트리밍
- SSE보다 유연한 양방향 스트리밍 지원
- POST 요청으로 스트림 응답 수신 가능

**HTTP Chunked Encoding:**
```
HTTP/1.1 200 OK
Transfer-Encoding: chunked
Content-Type: application/json

{"jsonrpc":"2.0","id":1,"result":"chunk1"}\n
{"jsonrpc":"2.0","id":1,"result":"chunk2"}\n
{"jsonrpc":"2.0","id":1,"result":"chunk3"}\n
0\r\n\r\n  (종료 마커)
```

**특징:**
- ✅ **양방향 스트리밍**: POST 요청 + 스트림 응답
- ✅ **유연성**: JSON 라인 단위로 파싱 가능
- ✅ **대용량 데이터**: 메모리 효율적 처리
- ✅ **알림 지원**: SSE와 조합 가능

#### 💻 구현

**1. 서버 - Python**

파일: `src/server/mcp_server.py`

```python
def do_POST(self):
    if self.path == '/messages':
        content_length = int(self.headers['Content-Length'])
        body = self.rfile.read(content_length)
        request = json.loads(body)

        if request['method'] == 'stream':
            # Chunked Transfer Encoding 헤더
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Transfer-Encoding', 'chunked')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()

            # 5개 청크 전송
            for i in range(5):
                chunk = {
                    "jsonrpc": "2.0",
                    "id": request['id'],
                    "result": f"Chunk {i+1}"
                }
                # 각 청크를 JSON 라인으로 전송
                self.wfile.write((json.dumps(chunk) + '\n').encode())
                self.wfile.flush()
                time.sleep(1)

            # 종료 청크
            final = {
                "jsonrpc": "2.0",
                "id": request['id'],
                "result": "Stream ended"
            }
            self.wfile.write((json.dumps(final) + '\n').encode())
            self.wfile.flush()
```

**2. 클라이언트 - 브라우저**

파일: `src/app/mcpClientStreamableHttp.ts`

```typescript
export class McpStreamableHttpClient {
    async stream(onChunk: (response: JsonRpcResponse) => void): Promise<void> {
        const response = await fetch('http://localhost:8002/messages', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: uuidv4(),
                method: "stream"
            })
        })

        // ReadableStream으로 청크 읽기
        const reader = response.body?.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
            const {done, value} = await reader!.read()
            if (done) break

            buffer += decoder.decode(value, {stream: true})
            const lines = buffer.split('\n')
            buffer = lines.pop() || ''

            for (const line of lines) {
                if (line.trim()) {
                    const chunk = JSON.parse(line)
                    onChunk(chunk)  // 각 청크마다 콜백 호출
                }
            }
        }
    }
}
```

**스트림 처리 흐름:**
```
1. POST /messages (method: "stream")
   ↓
2. Server: Transfer-Encoding: chunked
   ↓
3. Client: ReadableStream 읽기
   ↓
4. 버퍼링: \n 단위로 JSON 파싱
   ↓
5. 각 청크마다 onChunk() 콜백 호출
```

---

## 4. 파일 구조와 역할

### 4.1 클라이언트 계층 구조

```
┌─────────────────────────────────────────────────┐
│           UI Layer (Components)                  │
│  ┌──────────────┐  ┌──────────────┐             │
│  │ McpTest.tsx  │  │ ConsoleLog   │             │
│  │   (메인 UI)   │  │ TransportTabs│             │
│  └──────────────┘  └──────────────┘             │
└────────────┬────────────────────────────────────┘
             │
┌────────────▼────────────────────────────────────┐
│          Hook Layer (Business Logic)            │
│  ┌──────────────────┐  ┌──────────────────┐    │
│  │ useStdioClient   │  │ useSSEClient     │    │
│  │ useStreamableHttp│  │ useTransportLogs │    │
│  └──────────────────┘  └──────────────────┘    │
└────────────┬────────────────────────────────────┘
             │
┌────────────▼────────────────────────────────────┐
│        Client Layer (Transport)                 │
│  ┌──────────────────┐  ┌──────────────────┐    │
│  │ McpStdioBrowser  │  │ McpSSEClient     │    │
│  │ McpStreamableHttp│  │                  │    │
│  └──────────────────┘  └──────────────────┘    │
└────────────┬────────────────────────────────────┘
             │
┌────────────▼────────────────────────────────────┐
│       Network / IPC                             │
│  Fetch API, EventSource, Next.js API Route      │
└─────────────────────────────────────────────────┘
```

### 4.2 주요 파일 상세

#### 🎨 UI 컴포넌트

**`src/components/McpTest.tsx`**
- **역할**: 메인 컨테이너 컴포넌트
- **책임**:
  - 세 가지 전송 방식 탭 관리
  - 각 전송 방식별 훅 초기화
  - 로그 상태 관리 및 표시
- **핵심 코드**:
```typescript
export default function McpPage() {
    const [activeTab, setActiveTab] = useState<TransportType>('streamableHttp')
    const {appendLog, getLogs, clearLogs} = useTransportLogs()

    const stdioClient = useStdioClient(appendLog)
    const sseClient = useSSEClient(appendLog)
    const httpClient = useStreamableHttpClient(appendLog)

    return (
        <TransportTabs activeTab={activeTab} onTabChange={setActiveTab} />
        <ConsoleLog logs={getLogs(activeTab)} transport={activeTab} />
    )
}
```

**`src/components/mcp/TransportTabs.tsx`**
- **역할**: 전송 방식 선택 탭
- **책임**: stdio, SSE, HTTP 간 전환

**`src/components/mcp/ConsoleLog.tsx`**
- **역할**: 로그 표시 컴포넌트
- **책임**:
  - 로그 엔트리 시간 포맷팅
  - 타입별 색상 구분 (request: 파랑, response: 초록, error: 빨강)
  - 스크롤 가능한 로그 뷰

**`src/components/mcp/transport/StdioControls.tsx`**
- **역할**: Stdio 제어 버튼
- **책임**: Init, Echo 버튼 UI

**`src/components/mcp/transport/SSEControls.tsx`**
- **역할**: SSE 제어 버튼
- **책임**: SSE 연결/해제, Init, Echo 버튼 UI

**`src/components/mcp/transport/StreamableHttpControls.tsx`**
- **역할**: HTTP 제어 버튼
- **책임**: Init, Echo, Stream, SSE 연결/해제 버튼 UI

#### 🪝 비즈니스 로직 훅

**`src/hooks/useTransportLogs.ts`**
- **역할**: 전송 방식별 로그 상태 관리
- **책임**:
  - stdio, SSE, HTTP 각각 독립적인 로그 배열 유지
  - 로그 추가, 조회, 초기화 함수 제공
- **핵심 코드**:
```typescript
export function useTransportLogs() {
    const [stdioLogs, setStdioLogs] = useState<LogEntry[]>([])
    const [sseLogs, setSseLogs] = useState<LogEntry[]>([])
    const [httpLogs, setHttpLogs] = useState<LogEntry[]>([])

    const appendLog = useCallback((transport: TransportType, message: string, type: LogEntry['type']) => {
        const entry: LogEntry = {timestamp: new Date(), message, type}
        // transport에 따라 해당 로그 배열에 추가
    }, [])

    return {appendLog, getLogs, clearLogs}
}
```

**`src/hooks/transport/useStdioClient.ts`**
- **역할**: Stdio 클라이언트 로직
- **책임**:
  - `McpStdioBrowserClient` 인스턴스 관리
  - Init, Echo 요청 처리
  - 로그 기록

**`src/hooks/transport/useSSEClient.ts`**
- **역할**: SSE 클라이언트 로직
- **책임**:
  - `McpSSEClient` 인스턴스 관리
  - EventSource 연결 상태 관리
  - Init, Echo 요청 및 알림 수신 처리

**`src/hooks/transport/useStreamableHttpClient.ts`**
- **역할**: HTTP 클라이언트 로직
- **책임**:
  - `McpStreamableHttpClient` 인스턴스 관리
  - Init, Echo, Stream 요청 처리
  - SSE 알림 구독 관리

#### 🌐 전송 계층 클라이언트

**`src/app/mcpClientStdioBrowser.ts`**
- **역할**: Stdio 브라우저 클라이언트
- **책임**:
  - Next.js API Route와 통신
  - 연결 생성, 요청 전송, 연결 종료
- **핵심 메서드**:
  - `connect()`: API Route로 stdio 연결 생성
  - `sendRequest()`: JSON-RPC 요청 전송
  - `disconnect()`: 연결 종료

**`src/app/mcpClientSSE.ts`**
- **역할**: SSE 클라이언트
- **책임**:
  - EventSource로 알림 구독
  - Fetch API로 POST 요청
- **핵심 메서드**:
  - `connect()`: EventSource 생성 및 메시지 리스너
  - `initialize()`, `echo()`: POST /messages 요청
  - `disconnect()`: EventSource 닫기

**`src/app/mcpClientStreamableHttp.ts`**
- **역할**: Streamable HTTP 클라이언트
- **책임**:
  - ReadableStream으로 청크 읽기
  - EventSource로 SSE 알림 구독
- **핵심 메서드**:
  - `initialize()`, `echo()`: 단일 응답
  - `stream()`: 스트림 응답 (ReadableStream)
  - `connectGetSse()`: EventSource 연결

#### 🔌 API 라우트

**`src/app/api/stdio/route.ts`**
- **역할**: Stdio 프록시 서버
- **책임**:
  - Python 프로세스 생성 및 관리
  - stdin/stdout 통신 중개
  - 연결 ID별 프로세스 매핑
- **핵심 함수**:
  - `handleConnect()`: `spawn()` 프로세스 생성
  - `handleRequest()`: stdin 쓰기, stdout 읽기
  - `processBuffer()`: JSON 라인 파싱

#### 🐍 Python 서버

**`src/server/mcp_server.py`**
- **역할**: 통합 MCP 서버
- **모드**:
  - `stdio`: stdin/stdout 통신
  - `sse`: SSE + POST 엔드포인트
  - `http`: Streamable HTTP + SSE
- **주요 메서드**:
  - `initialize`: 프로토콜 버전 협상
  - `echo`: 메시지 에코
  - `stream`: 청크 스트리밍 (HTTP만)

#### 📦 타입 정의

**`src/types/jsonrpc.ts`**
- **역할**: JSON-RPC 2.0 타입 정의
- **내용**: `JsonRpcRequest`, `JsonRpcResponse`

**`src/types/mcp.ts`**
- **역할**: MCP 관련 타입 정의
- **내용**:
  - `TransportType`: 'stdio' | 'sse' | 'streamableHttp'
  - `LogEntry`: {timestamp, message, type}
  - `TABS`: 탭 정보 배열

---

## 5. 데이터 플로우

### 5.1 Stdio 요청-응답 플로우

```
┌─────────────┐     1. handleInit()    ┌──────────────────┐
│  UI Button  │───────────────────────→│ useStdioClient   │
│  (POST Init)│                        │  Hook            │
└─────────────┘                        └────────┬─────────┘
                                                │
                                                │ 2. connect() + initialize()
                                                ▼
                                       ┌──────────────────┐
                                       │ McpStdioBrowser  │
                                       │  Client          │
                                       └────────┬─────────┘
                                                │
                                                │ 3. POST /api/stdio
                                                ▼
                                       ┌──────────────────┐
                                       │ Next.js API      │
                                       │  Route           │
                                       └────────┬─────────┘
                                                │
                                                │ 4. process.stdin.write()
                                                ▼
                                       ┌──────────────────┐
                                       │ Python Process   │
                                       │  (MCP Server)    │
                                       └────────┬─────────┘
                                                │
                                                │ 5. stdout.write() (response)
                                                ▼
                                       ┌──────────────────┐
                                       │ API Route        │
                                       │  processBuffer() │
                                       └────────┬─────────┘
                                                │
                                                │ 6. NextResponse.json()
                                                ▼
                                       ┌──────────────────┐
                                       │ Client           │
                                       │  resolve(response)│
                                       └────────┬─────────┘
                                                │
                                                │ 7. appendLog()
                                                ▼
                                       ┌──────────────────┐
                                       │ UI Console       │
                                       │  로그 표시       │
                                       └──────────────────┘
```

### 5.2 SSE 알림 플로우

```
┌─────────────┐     1. handleNotifications()  ┌──────────────────┐
│  UI Button  │──────────────────────────────→│ useSSEClient     │
│  (GET SSE)  │                               │  Hook            │
└─────────────┘                               └────────┬─────────┘
                                                       │
                                                       │ 2. connect(onMessage)
                                                       ▼
                                              ┌──────────────────┐
                                              │ McpSSEClient     │
                                              │  EventSource     │
                                              └────────┬─────────┘
                                                       │
                                                       │ 3. GET /sse (장기 연결)
                                                       ▼
                                              ┌──────────────────┐
                                              │ Python Server    │
                                              │  (Thread)        │
                                              └────────┬─────────┘
                                                       │
                                                       │ 4. 5초마다
                                                       │ data: {...}\n\n
                                                       ▼
                                              ┌──────────────────┐
                                              │ EventSource      │
                                              │  onmessage       │
                                              └────────┬─────────┘
                                                       │
                                                       │ 5. onMessage(data)
                                                       ▼
                                              ┌──────────────────┐
                                              │ Hook             │
                                              │  appendLog()     │
                                              └────────┬─────────┘
                                                       │
                                                       │ 6. 상태 업데이트
                                                       ▼
                                              ┌──────────────────┐
                                              │ UI Console       │
                                              │  실시간 로그     │
                                              └──────────────────┘
```

### 5.3 Streamable HTTP 스트림 플로우

```
┌─────────────┐     1. handleStream()    ┌──────────────────┐
│  UI Button  │─────────────────────────→│ useStreamableHttp│
│ (POST Stream)│                         │  Hook            │
└─────────────┘                          └────────┬─────────┘
                                                  │
                                                  │ 2. stream(onChunk)
                                                  ▼
                                         ┌──────────────────┐
                                         │ McpStreamableHttp│
                                         │  Client          │
                                         └────────┬─────────┘
                                                  │
                                                  │ 3. POST /messages
                                                  │    method: "stream"
                                                  ▼
                                         ┌──────────────────┐
                                         │ Python Server    │
                                         │  do_POST()       │
                                         └────────┬─────────┘
                                                  │
                                                  │ 4. Chunked Transfer
                                                  │    JSON\nJSON\nJSON\n
                                                  ▼
                                         ┌──────────────────┐
                                         │ Client           │
                                         │  ReadableStream  │
                                         └────────┬─────────┘
                                                  │
                                                  │ 5. while (read())
                                                  │    각 \n마다 JSON.parse()
                                                  ▼
                                         ┌──────────────────┐
                                         │ onChunk(chunk)   │
                                         │  (5번 호출)      │
                                         └────────┬─────────┘
                                                  │
                                                  │ 6. appendLog() x5
                                                  ▼
                                         ┌──────────────────┐
                                         │ UI Console       │
                                         │  청크별 로그 표시│
                                         └──────────────────┘
```

---

## 6. 핵심 설계 패턴

### 6.1 계층 분리 (Layered Architecture)

```
UI Layer        → 사용자 인터랙션, 로그 표시
   ↓
Hook Layer      → 비즈니스 로직, 상태 관리
   ↓
Client Layer    → 전송 프로토콜 추상화
   ↓
Transport Layer → 실제 네트워크/IPC 통신
```

**장점:**
- 각 계층의 책임 명확
- 테스트 용이성
- 전송 방식 교체 시 Client Layer만 변경

### 6.2 팩토리 패턴 (Factory Pattern)

```typescript
// 클라이언트 생성 팩토리
export const createStdioBrowserClient = () => new McpStdioBrowserClient()
export const createSSEClient = () => new McpSSEClient()
export const createStreamableHttpClient = () => new McpStreamableHttpClient()
```

**목적:**
- 클라이언트 인스턴스 생성 캡슐화
- 의존성 주입 용이

### 6.3 옵저버 패턴 (Observer Pattern)

**SSE 알림:**
```typescript
// 구독
client.connect((message) => {
    appendLog('sse', message, 'notification')
})

// 발행 (서버)
eventSource.onmessage = (event) => {
    onMessage(JSON.parse(event.data))
}
```

**목적:**
- 서버 주도 이벤트 처리
- 느슨한 결합

### 6.4 커맨드 패턴 (Command Pattern)

**JSON-RPC 메서드:**
```typescript
interface Command {
    method: string
    params?: any
}

// 사용
sendRequest("initialize", {...})
sendRequest("echo", {message: "hello"})
sendRequest("stream", {})
```

**목적:**
- 메서드 호출 객체화
- 요청-응답 매칭 용이

### 6.5 프록시 패턴 (Proxy Pattern)

**Stdio API Route:**
```
Browser (불가능) → Next.js API Route (프록시) → Python Process
```

**목적:**
- 브라우저 환경 제약 우회
- 중앙 집중식 프로세스 관리

### 6.6 스트림 패턴 (Stream Pattern)

**버퍼링 + 청크 처리:**
```typescript
let buffer = ''
while (true) {
    const {value} = await reader.read()
    buffer += decoder.decode(value)
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
        processChunk(JSON.parse(line))
    }
}
```

**목적:**
- 메모리 효율적 대용량 데이터 처리
- 실시간 청크 처리

---

## 7. 전송 방식 비교표

| 특성 | Stdio | SSE | Streamable HTTP |
|------|-------|-----|-----------------|
| **방향성** | 양방향 (파이프 2개) | 단방향 (서버→클라이언트) | 양방향 (POST + Stream) |
| **브라우저 지원** | ❌ (Node.js만) | ✅ (EventSource) | ✅ (Fetch Stream) |
| **스트리밍** | ❌ | ✅ | ✅ |
| **알림** | ❌ | ✅ | ✅ (SSE 조합) |
| **자동 재연결** | ❌ | ✅ | ❌ |
| **복잡도** | 낮음 | 중간 | 높음 |
| **적용 사례** | CLI 도구, 로컬 IPC | 실시간 알림, 주식 티커 | 파일 다운로드, AI 스트리밍 |
| **네트워크 오버헤드** | 없음 (로컬) | 낮음 (HTTP/1.1) | 중간 (HTTP/1.1 Chunked) |

---

## 8. 확장 가능성

### 8.1 새로운 전송 방식 추가

1. **클라이언트 생성**: `src/app/mcpClient[Name].ts`
2. **훅 생성**: `src/hooks/transport/use[Name]Client.ts`
3. **UI 추가**: `src/components/mcp/transport/[Name]Controls.tsx`
4. **타입 확장**: `TransportType`에 추가

### 8.2 새로운 메서드 추가

**서버:**
```python
def handle_request(self, request):
    if request['method'] == 'newMethod':
        return {"result": "..."}
```

**클라이언트:**
```typescript
async newMethod(params: any): Promise<JsonRpcResponse> {
    return this.sendRequest("newMethod", params)
}
```

---

## 9. 트러블슈팅 가이드

### 9.1 Stdio 연결 실패

**증상**: "Stdio 프로세스가 연결되지 않음"

**원인**:
- Python 경로 오류
- `src/server/mcp_server.py` 파일 없음
- Next.js 서버 미실행

**해결**:
1. Python 설치 확인: `python --version`
2. 경로 확인: `ls src/server/mcp_server.py`
3. Next.js 재시작: `yarn dev`

### 9.2 SSE 연결 끊김

**증상**: "SSE 연결 끊김, 재연결 중..."

**원인**:
- Python 서버 미실행
- 포트 충돌 (8001)
- 네트워크 타임아웃

**해결**:
1. 서버 실행: `yarn server:sse`
2. 포트 확인: `netstat -an | grep 8001`
3. 방화벽 해제

### 9.3 스트림 데이터 누락

**증상**: 청크 일부만 수신

**원인**:
- 버퍼링 로직 오류
- `\n` 구분자 누락

**해결**:
1. 서버: 각 JSON 뒤 `\n` 확인
2. 클라이언트: `buffer.split('\n')` 로직 검증

---

## 10. 참고 자료

- [JSON-RPC 2.0 Specification](https://www.jsonrpc.org/specification)
- [Server-Sent Events - MDN](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)
- [HTTP Chunked Transfer Encoding](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Transfer-Encoding)
- [Node.js Child Process](https://nodejs.org/api/child_process.html)
- [Fetch Streams API](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API)

---

## 결론

이 프로젝트는 **MCP 프로토콜의 세 가지 전송 방식**을 학습하고 비교하기 위한 참고 구현입니다. 각 전송 방식의 **이론적 배경**, **구현 세부사항**, **적용 사례**를 이해함으로써, 실무에서 상황에 맞는 전송 방식을 선택할 수 있습니다.

**핵심 교훈:**
1. **Stdio**: 로컬 IPC, 단순 요청-응답
2. **SSE**: 실시간 서버 알림, 브라우저 네이티브
3. **Streamable HTTP**: 대용량 스트리밍, 양방향 통신

각 파일의 역할과 데이터 플로우를 이해하면, MCP 기반 애플리케이션을 자신 있게 설계하고 확장할 수 있습니다.
