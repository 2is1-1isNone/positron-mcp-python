/*---------------------------------------------------------------------------------------------
 *  Copyright (C) 2026 Posit Software, PBC. All rights reserved.
 *  Licensed under the Elastic License 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------------*/

import * as positron from 'positron';

/**
 * Find the active Python session ID, preferring the foreground session.
 */
async function getPythonSessionId(): Promise<string> {
	const foreground = await positron.runtime.getForegroundSession();
	if (foreground && foreground.runtimeMetadata.languageId === 'python') {
		return foreground.metadata.sessionId;
	}
	const sessions = await positron.runtime.getActiveSessions();
	const py = sessions.find(s => s.runtimeMetadata.languageId === 'python');
	if (!py) {
		throw new Error('No active Python session found. Start a Python interpreter in Positron first.');
	}
	return py.metadata.sessionId;
}

/**
 * List all variables in the active Python session.
 */
export async function getVariables(): Promise<object[]> {
	const sessionId = await getPythonSessionId();
	const vars = await positron.runtime.getSessionVariables(sessionId);
	const rootLevel = vars[0] ?? [];
	return rootLevel.map(v => ({
		name: v.display_name,
		type: v.display_type,
		type_info: v.type_info,
		value_preview: v.display_value,
		length: v.length,
		size: v.size,
		has_children: v.has_children,
	}));
}

/**
 * Get a preview of a named dataframe: shape, dtypes, and first 5 rows.
 */
export async function getDataframe(name: string): Promise<object> {
	// The name is inserted into Python code below, so allow only a plain identifier
	if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
		throw new Error('Invalid DataFrame name: must be a plain Python variable name.');
	}
	const sessionId = await getPythonSessionId();
	const code = [
		'import json as _json_mcp',
		`_df_mcp = ${name}`,
		'_result_mcp = {',
		'    "shape": list(_df_mcp.shape),',
		'    "dtypes": {str(k): str(v) for k, v in _df_mcp.dtypes.items()},',
		'    "head": _df_mcp.head(5).to_dict(orient="records")',
		'}',
		'print(_json_mcp.dumps(_result_mcp))',
	].join('\n');
	const result = await positron.runtime.evaluateCode('python', code, undefined, sessionId);
	try {
		return JSON.parse(result.output.trim());
	} catch {
		throw new Error(`Failed to parse dataframe preview. Output: ${result.output}`);
	}
}

/**
 * Execute Python code silently in the active session and return output.
 */
export async function executePython(code: string): Promise<{ result: any; output: string }> {
	const sessionId = await getPythonSessionId();
	const result = await positron.runtime.evaluateCode('python', code, undefined, sessionId);
	return { result: result.result, output: result.output };
}
