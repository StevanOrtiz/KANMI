# Commission Suite MCP

Lets an AI create and read projects in the Commission Suite database
(`%APPDATA%\com.darpa.commissionsuite\data.db`, or the folder in `COMMISSION_SUITE_DATA`).

Run `npm install` in this folder, then add it to Claude Code from the repository root:

    claude mcp add commission-suite -- node "$PWD/mcp-server/index.mjs"

Claude Desktop (`claude_desktop_config.json`), with the path to your clone:

    "commission-suite": { "command": "node", "args": ["<repo>/mcp-server/index.mjs"] }

Tools: get_overview, list_projects, get_project, suggest_delivery_date, create_project,
add_tasks, update_task, update_project, add_reference.

Needs Node 22.5+ and a database opened at least once by Commission Suite 0.3.0 or newer.
The app picks up changes within a couple of seconds. Dates are `YYYY-MM-DD`.
