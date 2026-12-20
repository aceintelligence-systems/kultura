# AGENTS.md

## File reading rules
- Before reading a file, use grep or glob to locate the exact line range.
- Read only the relevant lines, not the entire file.
- Do not re-read a file you have already read in this session unless it has been modified.
- Prefer MCP file tools (semantic-cache) over shell commands like sed, cat, or grep when available.
- If you have explored more than 5 files without writing code, summarize what you know and ask before continuing.
