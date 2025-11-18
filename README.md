# MCP Client

MCP(Model Context Protocol) 클라이언트와 FastAPI 서버를 결합한 풀스택 애플리케이션입니다.

## 프로젝트 구조

```
mcp-client/
├── src/                    # Next.js 프론트엔드 소스
│   ├── app/               # App Router 페이지
│   └── components/        # React 컴포넌트
├── mcp-server/            # FastAPI 백엔드 서버
├── venv/                  # Python 가상환경
└── public/                # 정적 파일
```

## 기술 스택

### Frontend

-   Next.js 15
-   TypeScript
-   React
-   Tailwind CSS

### Backend

-   Python 3.x
-   FastAPI
-   Uvicorn

## 설치 및 실행

### Prerequisites

-   Node.js 18.x 이상
-   Python 3.8 이상
-   npm 또는 yarn

### Frontend 설정

1. 프로젝트 클론 및 의존성 설치:

```bash
git clone [repository-url]
cd mcp-client
npm install
```

2. 환경 변수 설정:
   `.env.local` 파일을 생성하고 필요한 환경 변수를 설정합니다.

3. 개발 서버 실행:

```bash
npm run dev
```

프론트엔드는 [http://localhost:3000](http://localhost:3000)에서 실행됩니다.

### Backend 설정

1. Python 가상환경 생성 및 활성화:

**Windows:**

```bash
python -m venv venv
venv\Scripts\activate
```

**Mac/Linux:**

```bash
python -m venv venv
source venv/bin/activate
```

2. Python 패키지 설치:

```bash
pip install -r requirements.txt
# 또는 개별 설치
pip install fastapi uvicorn
```

3. FastAPI 서버 실행:

```bash
cd mcp-server
uvicorn main:app --reload --port 8000
```

백엔드 서버는 [http://localhost:8000](http://localhost:8000)에서 실행됩니다.

API 문서는 [http://localhost:8000/docs](http://localhost:8000/docs)에서 확인할 수 있습니다.

## 개발 명령어

### Frontend

```bash
# 개발 서버 실행
npm run dev

# 프로덕션 빌드
npm run build

# 프로덕션 서버 실행
npm start

# 린트 검사
npm run lint
```

### Backend

```bash
# 개발 서버 실행 (자동 리로드)
uvicorn main:app --reload --port 8000

# 프로덕션 서버 실행
uvicorn main:app --host 0.0.0.0 --port 8000
```

## 주요 기능

-   MCP 클라이언트 통신
-   FastAPI를 통한 RESTful API
-   실시간 스트리밍 응답 지원
-   TypeScript를 활용한 타입 안전성

## API 엔드포인트

-   `GET /` - 서버 상태 확인
-   `GET /docs` - Swagger UI API 문서
-   추가 엔드포인트는 `/mcp-server/main.py` 참조

## 환경 변수

### Frontend (.env.local)

```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### Backend

필요한 환경 변수는 `mcp-server/config.json` 또는 환경 변수로 설정

## 테스트

### Frontend

```bash
npm test
```

### Backend

```bash
pytest
```

## 배포

### Frontend (Vercel)

```bash
npm run build
vercel deploy
```

### Backend (Docker)

```bash
docker build -t mcp-server .
docker run -p 8000:8000 mcp-server
```
