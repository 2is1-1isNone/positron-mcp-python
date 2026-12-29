# Positron MCP: Python Bridge

A [Positron](https://github.com/posit-dev/positron) extension that exposes your live Python session as an [MCP](https://modelcontextprotocol.io) server. It lets Claude Code list your variables, preview DataFrames, and run code in the same session you are working in.

> [!WARNING]
> `execute_python` runs arbitrary code in your session, with your user's permissions. Review tool calls before you approve them.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_variables` | none | Name, type, size and value preview of each variable |
| `get_dataframe` | `name` | Shape, column dtypes and first 5 rows of a pandas DataFrame |
| `execute_python` | `code` | The result and output of the code, run without showing it in the console |

The tools use the foreground session if it is Python. Otherwise they use the first active Python session they find.

## How it works

```
Claude Code <-- stdio --> bridge.js <-- HTTP on 127.0.0.1 --> extension in Positron <--> Python session
```

1. When Positron starts, the extension opens an HTTP server on a random localhost port.
2. It writes the port and a new access token to `~/.positron/mcp-python-port.json`, and copies the bridge script to `~/.positron/mcp-python-bridge.js`.
3. Claude Code launches the bridge, which reads that file and forwards MCP messages to the extension.

## Install

The extension uses Positron's built-in API and build system, so it is built inside a Positron source checkout. It is not packaged as a standalone `.vsix`.

1. Set up a [Positron](https://github.com/posit-dev/positron) development checkout.

2. From the root of that checkout, clone this repo into `extensions`:

   ```bash
   git clone https://github.com/2is1-1isNone/positron-mcp-python.git extensions/positron-mcp-python
   ```

3. Register the extension in Positron's build files, following the entries already there:

   | File | Entry to add |
   | --- | --- |
   | `build/gulpfile.extensions.ts` | `'extensions/positron-mcp-python/tsconfig.json'` |
   | `build/npm/dirs.ts` | `'extensions/positron-mcp-python'` |
   | `build/lib/extensions.ts` | `'positron-mcp-python'` |

4. Install dependencies and compile, still from the Positron root:

   ```bash
   npm install --prefix extensions/positron-mcp-python
   npm run build-start
   npm run build-check
   ```

   `build-start` runs Positron's build daemons in the background. `build-check` waits for them to finish and prints any compile errors. If the daemons were already running, run `npm run build-stop` first so they pick up the new extension.

5. Launch your development build of Positron.

## Connect Claude Code

Start Positron once so that it creates the bridge script, then register it. Node.js must be on your `PATH`.

```bash
claude mcp add python-positron -- node "/absolute/path/to/home/.positron/mcp-python-bridge.js"
```

Or add it to a project's `.mcp.json`:

```json
{
  "mcpServers": {
    "python-positron": {
      "command": "node",
      "args": ["C:\\Users\\you\\.positron\\mcp-python-bridge.js"]
    }
  }
}
```

To find the exact path for your machine, run **Positron MCP Python: Show MCP Python Bridge Status** from the Command Palette.

Then start a Python session in Positron and ask Claude Code something like "What variables are in my Python session?"

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Connection closed", or the server fails to connect | The bridge exits if it finds no port file within 10 seconds. Open Positron, then reconnect with `/mcp` in Claude Code. |
| "Positron MCP server is not running" | Positron was closed after the bridge started. Reopen it and try again. |
| "No active Python session found" | Start a Python interpreter in Positron. |
| "Failed to parse dataframe preview" | See the DataFrame limitation below. Use `execute_python` instead, for example with `print(df.head())`. |

## Limitations

- **One window at a time.** All Positron windows share one port file. The last window to start is the one Claude Code reaches, and closing any window removes the file.
- **DataFrame previews must be valid JSON.** `get_dataframe` fails if the first 5 rows contain values such as timestamps or `NaN`.
- **Previews leave variables behind.** `get_dataframe` assigns `_json_mcp`, `_df_mcp` and `_result_mcp` in your session.

## Security

- The server listens only on `127.0.0.1`.
- Every request needs a random token that is regenerated each time the extension starts.
- Requests with an `Origin` header or an unexpected `Host` are rejected, which blocks access from web pages.
- The port file contains the token. It is created with owner-only permissions on macOS and Linux; on Windows it relies on your user profile's permissions. Do not share or commit it.

## License

The source file headers specify the Elastic License 2.0, copyright Posit Software, PBC.
