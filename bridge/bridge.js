#!/usr/bin/env node
// Positron MCP Python Bridge
// Spawned by Claude Code as a stdio MCP server.
// Reads ~/.positron/mcp-python-port.json to find the HTTP MCP server running
// inside the Positron extension host, then proxies stdio JSON-RPC <-> HTTP.
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const PORT_FILE = path.join(os.homedir(), '.positron', 'mcp-python-port.json');
const MAX_RETRIES = 20;
const RETRY_INTERVAL_MS = 500;

function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

function readEndpoint() {
	try {
		const { port, token } = JSON.parse(fs.readFileSync(PORT_FILE, 'utf-8'));
		if (port && token) { return { port, token }; }
	} catch { /* missing or incomplete */ }
	return null;
}

async function waitForEndpoint() {
	for (let i = 0; i < MAX_RETRIES; i++) {
		if (readEndpoint()) { return; }
		await sleep(RETRY_INTERVAL_MS);
	}
	process.stderr.write('[mcp-bridge] Timed out waiting for port file: ' + PORT_FILE + '\n');
	process.exit(1);
}

function postToMcp({ port, token }, body) {
	return new Promise((resolve, reject) => {
		const bodyStr = JSON.stringify(body);
		const req = http.request(
			{
				hostname: '127.0.0.1',
				port,
				path: '/mcp',
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Authorization': `Bearer ${token}`,
					'Content-Length': Buffer.byteLength(bodyStr),
				},
			},
			(res) => {
				if (res.statusCode === 202) {
					// Notification acknowledged - no response to forward
					resolve(null);
					res.resume();
					return;
				}
				if (res.statusCode === 401 || res.statusCode === 403) {
					reject(new Error('Positron MCP server rejected the request (HTTP ' + res.statusCode + ')'));
					res.resume();
					return;
				}
				let data = '';
				res.on('data', chunk => { data += chunk; });
				res.on('end', () => {
					try { resolve(JSON.parse(data)); }
					catch (e) { reject(new Error('Bad JSON from MCP server: ' + data)); }
				});
			},
		);
		req.on('error', reject);
		req.write(bodyStr);
		req.end();
	});
}

async function main() {
	await waitForEndpoint();

	const rl = readline.createInterface({ input: process.stdin, terminal: false });

	rl.on('line', async (line) => {
		const trimmed = line.trim();
		if (!trimmed) { return; }
		let msg;
		try {
			msg = JSON.parse(trimmed);
		} catch {
			process.stderr.write('[mcp-bridge] Bad JSON on stdin: ' + trimmed + '\n');
			return;
		}
		try {
			// Re-read each time: the port and token change when Positron restarts
			const endpoint = readEndpoint();
			if (!endpoint) { throw new Error('Positron MCP server is not running'); }
			const response = await postToMcp(endpoint, msg);
			if (response !== null) {
				process.stdout.write(JSON.stringify(response) + '\n');
			}
		} catch (err) {
			// Write a JSON-RPC error back to Claude Code
			const errResponse = {
				jsonrpc: '2.0',
				id: msg.id ?? null,
				error: { code: -32603, message: String(err.message) },
			};
			process.stdout.write(JSON.stringify(errResponse) + '\n');
		}
	});

	rl.on('close', () => process.exit(0));
}

main().catch(err => {
	process.stderr.write('[mcp-bridge] Fatal: ' + err.message + '\n');
	process.exit(1);
});
