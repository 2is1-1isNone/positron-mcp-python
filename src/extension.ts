/*---------------------------------------------------------------------------------------------
 *  Copyright (C) 2026 Posit Software, PBC. All rights reserved.
 *  Licensed under the Elastic License 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from 'path';
import * as vscode from 'vscode';
import { McpServer } from './mcpServer.js';
import { bridgeDestPath, deletePortFile, writePortFile } from './portFile.js';

let mcpServer: McpServer | undefined;

export async function activate(context: vscode.ExtensionContext) {
	const log = vscode.window.createOutputChannel('Positron MCP Python', { log: true });
	context.subscriptions.push(log);

	mcpServer = new McpServer();
	try {
		const { port, token } = await mcpServer.start();
		const bridgeSrc = path.join(context.extensionPath, 'bridge', 'bridge.js');
		writePortFile(port, token, bridgeSrc);

		log.info(`MCP Python bridge started on port ${port}`);
		log.info(`Bridge script: ${bridgeDestPath()}`);
		log.info(`Add to .mcp.json: { "command": "node", "args": ["${bridgeDestPath().replace(/\\/g, '\\\\')}"] }`);
	} catch (err) {
		log.error(`Failed to start MCP Python bridge: ${err}`);
		vscode.window.showErrorMessage(`Positron MCP Python: Failed to start bridge. ${err}`);
	}

	context.subscriptions.push(
		vscode.commands.registerCommand('positron-mcp-python.showStatus', () => log.show()),
		{ dispose: () => { mcpServer?.stop(); deletePortFile(); } },
	);
}

export function deactivate() {
	mcpServer?.stop();
	deletePortFile();
}
