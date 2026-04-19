# ai-claude Project

## conversation-viewer.html

A single-file HTML app for viewing Claude conversation JSON exports from claude.ai.

### Features

- Load JSON via button click or drag-and-drop
- Displays conversation metadata: title, model, created date, message count
- Renders human/assistant messages with distinct styling
- Branching conversation support: a badge shows branch count; clicking opens a popover to switch threads
- Collapsible tool use and tool result blocks (green/blue/red based on type)
- Custom markdown renderer: headers (h1-h3), bold, italic, inline code, fenced code blocks, ordered/unordered lists, links, horizontal rules
- Image file rendering from `files[]` array

### Expected JSON Format

```
{
  name: string,
  model: string,
  created_at: ISO timestamp,
  current_leaf_message_uuid: string,
  chat_messages: [
    {
      uuid: string,
      parent_message_uuid: string,
      sender: "human" | "assistant",
      created_at: ISO timestamp,
      content: [
        { type: "text", text: string }
        { type: "tool_use", name, integration_name, message, input }
        { type: "tool_result", name, message, is_error, content[], display_content }
      ],
      files: [{ file_kind: "image", file_name, thumbnail_url }]
    }
  ]
}
```

### Architecture

Module-level state: `_messageMap` (uuid -> message), `_childrenMap` (uuid -> child uuids[]), `_currentData`.

Thread rendering walks from `current_leaf_message_uuid` up to root via `parent_message_uuid`, building `canonicalThread` in order. Branch switching calls `renderThread(leafUuid)` with the selected branch's leaf.

Key functions:
- `renderConversation(data)` -- entry point, builds maps, calls `renderThread`
- `renderThread(leafUuid)` -- walks tree root-to-leaf, renders all messages
- `findLeaf(startUuid)` -- DFS following last child to find deepest leaf
- `createMessageElement(message, canonicalPath)` -- builds DOM node with branch badge if branching
- `renderMessageContent(message)` -- dispatches content blocks to text/tool renderers
- `markdownToHtml(text)` -- custom line-by-line markdown parser (no external deps)
