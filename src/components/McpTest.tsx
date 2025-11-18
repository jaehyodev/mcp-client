"use client";

import { useState } from "react";
import { JsonRpcRequest, sendMcpRequest } from "../app/mcpClient";
import { v4 as uuidv4 } from "uuid";

export default function McpTest() {
    const [log, setLog] = useState<string[]>([]);

    const appendLog = (msg: string) => setLog((prev) => [...prev, msg]);

    /** MCP 초기화 요청 처리 */
    const handleInit = async () => {
        const id = uuidv4(); // 요청 ID 생성
        const req: JsonRpcRequest = {
            jsonrpc: "2.0",
            id: id,
            method: "echo",
            params: { message: "Hello MCP!" },
        };
        appendLog("→ initializing MCP...");
        const resp = await sendMcpRequest(req);
        resp.forEach((msg) => appendLog(`← response: ${JSON.stringify(msg)}`));
    };

    /** MCP Echo 요청 처리 */
    const handleEcho = async () => {
        const id = uuidv4(); // 요청 ID 생성
        const req: JsonRpcRequest = {
            jsonrpc: "2.0",
            id: id,
            method: "echo",
            params: { message: "Hello MCP!" },
        };
        appendLog(`→ request id=${id}, method=echo`);

        const resp = await sendMcpRequest(req);
        resp.forEach((msg) => appendLog(`← response: ${JSON.stringify(msg)}`));
    };

    /** MCP Stream 요청 처리 */
    const handleStream = async () => {
        const id = uuidv4();
        const req: JsonRpcRequest = {
            jsonrpc: "2.0",
            id,
            method: "stream",
            params: {},
        };
        appendLog(`→ request id=${id}, method=stream`);

        const resp = await sendMcpRequest(req);
        resp.forEach((msg) => appendLog(`← chunk: ${JSON.stringify(msg)}`));
        appendLog(`(stream ended)`);
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-8">
            <div className="max-w-3xl mx-auto">
                <div className="bg-white rounded-2xl shadow-xl p-8">
                    <h3 className="text-3xl font-bold text-gray-800 mb-6 text-center">
                        MCP HTTP Example
                    </h3>

                    <div className="flex gap-4 justify-center mb-8">
                        <button
                            onClick={handleInit}
                            className="px-6 py-3 bg-blue-500 hover:bg-blue-600 text-white font-semibold rounded-lg shadow-md transition-all duration-200 transform hover:scale-105 active:scale-95"
                        >
                            Echo
                        </button>
                        <button
                            onClick={handleEcho}
                            className="px-6 py-3 bg-blue-500 hover:bg-blue-600 text-white font-semibold rounded-lg shadow-md transition-all duration-200 transform hover:scale-105 active:scale-95"
                        >
                            Echo
                        </button>
                        <button
                            onClick={handleStream}
                            className="px-6 py-3 bg-indigo-500 hover:bg-indigo-600 text-white font-semibold rounded-lg shadow-md transition-all duration-200 transform hover:scale-105 active:scale-95"
                        >
                            Stream Numbers
                        </button>
                    </div>

                    <div className="bg-gray-900 rounded-lg p-6 shadow-inner">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                            <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                            <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                            <span className="ml-2 text-gray-400 text-sm font-mono">
                                Console
                            </span>
                        </div>

                        <div className="space-y-2 max-h-96 overflow-y-auto">
                            {log.length === 0 ? (
                                <div className="text-gray-500 font-mono text-sm italic">
                                    No logs yet. Click a button to start...
                                </div>
                            ) : (
                                log.map((l, i) => (
                                    <div
                                        key={i}
                                        className="font-mono text-sm text-green-400 hover:bg-gray-800 px-2 py-1 rounded transition-colors"
                                    >
                                        {l}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
