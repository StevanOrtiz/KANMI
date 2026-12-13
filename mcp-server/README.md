# Commission Suite MCP

Lets an AI create/read projects in the Commission Suite DB (`%APPDATA%\com.darpa.commissionsuite\data.db`).

Add to Claude Code:

    claude mcp add commission-suite -- node C:\Users\darpa\Desktop\sweet\mcp-server\index.mjs

Claude Desktop (`claude_desktop_config.json`):

    "commission-suite": { "command": "node", "args": ["C:\Users\darpa\Desktop\sweet\mcp-server\index.mjs"] }

Tools: get_overview, list_projects, get_project, suggest_delivery_date, create_project,
add_tasks, update_task, update_project, add_reference. Needs Node 22.5+.
The app only shows changes after reopening/refreshing the project view.
