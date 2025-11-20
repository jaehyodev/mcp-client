from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import asyncio
import json
import uuid

app = FastAPI()

# CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 테스트용: 모든 출처 허용
    allow_methods=["*"],  # GET, POST, OPTIONS 등 모든 메서드 허용
    allow_headers=["*"],
)

# 단일 JSON 응답
@app.post("/mcp")
async def mcp_endpoint(request: Request):
    req_json = await request.json()
    req_id = req_json.get("id")
    method = req_json.get("method")
    
    if method == "echo":
        print("Echo method called")
        # Echo 응답
        response = {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": req_json.get("params", {}).get("message", "")
        }
        return JSONResponse(response)
    elif method == "stream":                
        # Stream 응답
        print("Streaming method called")
        # Streamable HTTP / chunked JSON 응답 예시
        async def streamer():
            for i in range(5):
                chunk = {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": f"Chunk {i+1}"
                }
                yield json.dumps(chunk) + "\n"
                await asyncio.sleep(1)
            # 마지막 청크
            yield json.dumps({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": "Stream ended"
            }) + "\n"

        return StreamingResponse(streamer(), media_type="application/json")
    else:
        print("Method not found:", method)
        # 기본 응답
        return JSONResponse({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {
                "code": -32601,
                "message": "Method not found"
            }
        })