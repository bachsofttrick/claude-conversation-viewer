# Claude Conversation Viewer

A single-file HTML viewer for Claude conversation exports.

## Usage

1. Open [https://bachsofttrick.github.io/claude-conversation-viewer](https://bachsofttrick.github.io/claude-conversation-viewer) in any browser
2. Click **Load JSON** or drag and drop a `.json` file onto the page
3. The conversation renders immediately

To get a conversation JSON, export it from [Claude Exporter](https://github.com/agoramachina/claude-exporter).

## Features

- Renders human and assistant messages with distinct styles
- Collapsible tool use and tool result blocks
- Branching conversation support: a badge shows how many branches exist at a message; click it to switch threads
- Markdown rendering: headers, bold, italic, inline code, code blocks, lists, links
- Image attachments displayed inline

