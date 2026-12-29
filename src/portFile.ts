/*---------------------------------------------------------------------------------------------
 *  Copyright (C) 2026 Posit Software, PBC. All rights reserved.
 *  Licensed under the Elastic License 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const PORT_DIR = path.join(os.homedir(), '.positron');
const PORT_FILE = path.join(PORT_DIR, 'mcp-python-port.json');
const BRIDGE_DEST = path.join(PORT_DIR, 'mcp-python-bridge.js');

export interface PortFileData {
	port: number;
	token: string;
	bridge: string;
}

/**
 * Write the port file and copy the bridge script to ~/.positron/.
 * Called on extension activation after the HTTP server starts.
 */
export function writePortFile(port: number, token: string, bridgeSrcPath: string): void {
	fs.mkdirSync(PORT_DIR, { recursive: true, mode: 0o700 });
	// Copy bridge script to a stable location so .mcp.json can reference a fixed path
	fs.copyFileSync(bridgeSrcPath, BRIDGE_DEST);
	const data: PortFileData = { port, token, bridge: BRIDGE_DEST };
	// The file holds a secret: recreate it so the owner-only mode always applies.
	// Windows ignores the mode and relies on the user profile's permissions.
	deletePortFile();
	fs.writeFileSync(PORT_FILE, JSON.stringify(data), { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
}

/**
 * Remove the port file on deactivation.
 */
export function deletePortFile(): void {
	try { fs.unlinkSync(PORT_FILE); } catch { /* ignore */ }
}

/**
 * The stable path where the bridge script is copied.
 * This is the path to put in .mcp.json.
 */
export function bridgeDestPath(): string {
	return BRIDGE_DEST;
}
