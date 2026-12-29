/*---------------------------------------------------------------------------------------------
 *  Copyright (C) 2026 Posit Software, PBC. All rights reserved.
 *  Licensed under the Elastic License 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------------*/

import * as http from 'http';
import express from 'express';
import { getVariables, getDataframe, executePython } from './pythonTools.js';

const MCP_PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
	{
		name: 'get_variables',
		description: 'List all variables in the active Python session with their names, types, and value previews.',
		inputSchema: {
			type: 'object',
			properties: {},
			required: [],
		},
	},
	{
		name: 'get_dataframe',
		description: 'Get a preview of a named pandas DataFrame: shape, column dtypes, and first 5 rows.',
		inputSchema: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'The variable name of the DataFrame in the Python session' },
			},
			required: ['name'],
		},
	},
	{
		name: 'execute_python',
		description: 'Execute Python code silently in the active session and return the output.',
		inputSchema: {
			type: 'object',
			properties: {
				code: { type: 'string', description: 'Python code to execute' },
			},
			required: ['code'],
		},
	},
];

/**
 * Handles a single MCP JSON-RPC request and returns the response object,
 * or null if the message is a notification (no id).
 */
async function handleMcpMessage(msg: any): Promise<any | null> {
	// Notifications have no id - no response should be sent
	if (msg.id === undefined && msg.method !== undefined) {
		return null;
	}

	const respond = (result: any) => ({ jsonrpc: '2.0', id: msg.id, result });
	const error = (code: number, message: string) => ({
		jsonrpc: '2.0', id: msg.id,
		error: { code, message },
	});

	switch (msg.method) {
		case 'initialize':
			return respond({
				protocolVersion: MCP_PROTOCOL_VERSION,
				capabilities: { tools: {} },
				serverInfo: { name: 'positron-python', version: '0.0.1' },
			});

		case 'tools/list':
			return respond({ tools: TOOLS });

		case 'tools/call': {
			const { name, arguments: args } = msg.params ?? {};
			try {
				let content: object;
				if (name === 'get_variables') {
					const vars = await getVariables();
					content = { type: 'text', text: JSON.stringify(vars, null, 2) };
				} else if (name === 'get_dataframe') {
					const df = await getDataframe(args?.name);
					content = { type: 'text', text: JSON.stringify(df, null, 2) };
				} else if (name === 'execute_python') {
					const result = await executePython(args?.code);
					content = { type: 'text', text: JSON.stringify(result, null, 2) };
				} else {
					return error(-32601, `Unknown tool: ${name}`);
				}
				return respond({ content: [content] });
			} catch (err) {
				return respond({
					isError: true,
					content: [{ type: 'text', text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
				});
			}
		}

		default:
			return error(-32601, `Method not found: ${msg.method}`);
	}
}

/**
 * HTTP MCP server running inside the extension host.
 * Listens on a random localhost port; port is written to the port file.
 */
export class McpServer {
	private server: http.Server | undefined;
	private port: number = 0;

	async start(): Promise<number> {
		const app = express();
		app.use(express.json());

		app.post('/mcp', async (req, res) => {
			const msg = req.body;
			try {
				const response = await handleMcpMessage(msg);
				if (response === null) {
					// Notification - no response body, but HTTP requires a reply
					res.status(202).end();
				} else {
					res.json(response);
				}
			} catch (err) {
				res.json({
					jsonrpc: '2.0',
					id: msg?.id ?? null,
					error: { code: -32603, message: String(err) },
				});
			}
		});

		return new Promise((resolve, reject) => {
			this.server = app.listen(0, '127.0.0.1', () => {
				const addr = this.server!.address();
				if (!addr || typeof addr === 'string') {
					return reject(new Error('Failed to get server address'));
				}
				this.port = addr.port;
				resolve(this.port);
			});
			this.server.on('error', reject);
		});
	}

	stop(): void {
		this.server?.close();
	}
}
