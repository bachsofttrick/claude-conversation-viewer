// ============================================================================
// File Loading
// ============================================================================

const fileInput = document.getElementById('fileInput');
const loadButton = document.getElementById('loadButton');
const loadStatus = document.getElementById('loadStatus');
const chatArea = document.getElementById('chatArea');

// Module-level state for branch switching
let _messageMap = new Map();
let _childrenMap = new Map();
let _currentData = null;

// Open the hidden file picker when the visible load button is clicked.
loadButton.addEventListener('click', () => {
  fileInput.click();
});

// Start loading the selected file after the user chooses it in the file picker.
fileInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (file) {
    handleFileLoad(file);
  }
});

// Allow a dragged file to enter the page without the browser opening it.
document.addEventListener('dragover', (event) => {
  event.preventDefault();
  event.stopPropagation();
  document.body.style.backgroundColor = '#f0f3ff';
});

document.addEventListener('dragleave', (event) => {
  event.preventDefault();
  event.stopPropagation();
  document.body.style.backgroundColor = '#fafafa';
});

document.addEventListener('drop', (event) => {
  event.preventDefault();
  event.stopPropagation();
  document.body.style.backgroundColor = '#fafafa';

  // Only the first dropped file is used by this viewer.
  const files = event.dataTransfer.files;
  if (files.length > 0) {
    const file = files[0];
    if (file.type === 'application/json' || file.name.endsWith('.json')) {
      handleFileLoad(file);
    } else {
      loadStatus.textContent = 'Error: Please drop a JSON file';
      loadStatus.style.color = '#d32f2f';
    }
  }
});

// Read a file as text, parse its JSON, and render the conversation it contains.
// FileReader callbacks are used because browser file access is asynchronous.
function handleFileLoad(file) {
  const reader = new FileReader();

  // Parse and display the file after FileReader has finished reading it.
  reader.onload = (event) => {
    try {
      const data = JSON.parse(event.target.result);
      loadStatus.textContent = `Loaded: ${file.name}`;
      loadStatus.classList.add('success');
      renderConversation(data);
    } catch (error) {
      loadStatus.textContent = `Error parsing JSON: ${error.message}`;
      loadStatus.style.color = '#d32f2f';
    }
  };

  // Report errors caused by the browser failing to read the local file.
  reader.onerror = () => {
    loadStatus.textContent = 'Error reading file';
    loadStatus.style.color = '#d32f2f';
  };

  reader.readAsText(file);
}

// ============================================================================
// Conversation Rendering
// ============================================================================

function renderConversation(data) {
  // Store the loaded export so branch-related functions can use the same data.
  _currentData = data;

  // Update header with conversation metadata
  if (data.name) {
    document.getElementById('conversationTitle').textContent = data.name;
  }

  if (data.model) {
    document.getElementById('modelInfo').innerHTML =
      `Model: <strong>${escapeHtml(data.model)}</strong>`;
  }

  if (data.created_at) {
    const date = new Date(data.created_at);
    document.getElementById('dateInfo').innerHTML =
      `Created: <strong>${date.toLocaleDateString()} ${date.toLocaleTimeString()}</strong>`;
  }

  if (!data.chat_messages || !Array.isArray(data.chat_messages)) {
    chatArea.innerHTML = '<div class="empty-state"><p>No messages found</p></div>';
    return;
  }

  // Index messages by UUID so parent and child relationships can be resolved quickly.
  _messageMap = new Map();
  for (const message of data.chat_messages) {
    _messageMap.set(message.uuid, message);
  }

  // Build a second index containing every message UUID grouped by its parent UUID.
  for (const message of data.chat_messages) {
    const parentUuid = message.parent_message_uuid || '00000000-0000-4000-8000-000000000000';
    if (!_childrenMap.has(parentUuid)) {
      _childrenMap.set(parentUuid, []);
    }
    _childrenMap.get(parentUuid).push(message.uuid);
  }

  renderThread(data.current_leaf_message_uuid);
}

function findLeaf(startUuid) {
  // Follow the last child at each level until reaching a message with no children.
  // Conversation exports keep child order, so the last child represents the most
  // recent continuation used when a branch leaf is not explicitly selected.
  let uuid = startUuid;
  while (true) {
    const children = _childrenMap.get(uuid) || [];
    if (children.length === 0) return uuid;
    uuid = children[children.length - 1];
  }
}

function renderThread(leafUuid, autoScroll = true) {
  // Rebuild the visible thread from the selected leaf instead of incrementally
  // updating the DOM. This keeps branch switching and the displayed path in sync.
  chatArea.innerHTML = '';

  const rootUuid = '00000000-0000-4000-8000-000000000000';
  const canonicalThread = [];
  const canonicalPath = new Set();
  let currentUuid = leafUuid;

  // Walk backward from the leaf to the root, then prepend each message so the
  // resulting array is displayed in normal conversation order.
  while (currentUuid && currentUuid !== rootUuid) {
    const message = _messageMap.get(currentUuid);
    if (!message) break;
    canonicalThread.unshift(message);
    canonicalPath.add(currentUuid);
    currentUuid = message.parent_message_uuid;
  }

  for (const message of canonicalThread) {
    const messageEl = createMessageElement(message, canonicalPath);
    chatArea.appendChild(messageEl);
  }

  // Update header subtitle
  const header = document.querySelector('.header');
  let subtitle = header.querySelector('.header-subtitle');
  if (!subtitle) {
    subtitle = document.createElement('div');
    subtitle.className = 'header-subtitle';
    header.appendChild(subtitle);
  }
  subtitle.textContent = `${canonicalThread.length} messages in thread`;

  if (autoScroll) chatArea.scrollTop = chatArea.scrollHeight;
}

function getTextSnippet(message, maxLen = 60) {
  // Return a short label for branch choices, preferring readable text over tool data.
  if (!message.content) return '(no content)';
  for (const block of message.content) {
    if (block.type === 'text' && block.text) {
      const t = block.text.trim().replace(/\s+/g, ' ');
      return t.length > maxLen ? t.slice(0, maxLen) + '...' : t;
    }
  }
  for (const block of message.content) {
    if (block.type === 'tool_use') return `[tool: ${block.name}]`;
  }
  return '(no text)';
}

function createMessageElement(message, canonicalPath) {
  // Build the complete DOM element for one message, including sender, content,
  // timestamp, and a branch selector when the message has multiple children.
  const sender = message.sender || 'assistant';
  const messageDiv = document.createElement('div');
  messageDiv.className = `message message-${sender}`;
  messageDiv.setAttribute('data-uuid', message.uuid);

  const senderDiv = document.createElement('div');
  senderDiv.className = 'message-sender';
  senderDiv.textContent = sender === 'human' ? 'Human' : 'Assistant';

  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-body';
  contentDiv.innerHTML = renderMessageContent(message);

  const metaDiv = document.createElement('div');
  metaDiv.className = 'message-meta';

  const timeSpan = document.createElement('span');
  timeSpan.className = 'message-timestamp';
  timeSpan.textContent = new Date(message.created_at).toLocaleString();
  metaDiv.appendChild(timeSpan);

  // A message with multiple children is a branching point in the conversation tree.
  const children = _childrenMap.get(message.uuid) || [];
  if (children.length > 1) {
    const wrapper = document.createElement('span');
    wrapper.style.position = 'relative';

    const badgeSpan = document.createElement('span');
    badgeSpan.className = 'branch-badge';
    badgeSpan.textContent = `${children.length} branches`;

    const popover = document.createElement('div');
    popover.className = 'branch-popover';
    popover.style.display = 'none';

    // Each option renders the deepest thread below one immediate child.
    children.forEach((childUuid) => {
      const childMsg = _messageMap.get(childUuid);
      if (!childMsg) return;
      const leafUuid = findLeaf(childUuid);
      const isActive = canonicalPath.has(childUuid);
      const item = document.createElement('div');
      item.className = 'branch-option' + (isActive ? ' branch-option-active' : '');
      item.textContent = getTextSnippet(childMsg);
      // Switch to the selected branch while keeping the popover closed.
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.style.display = 'none';
        renderThread(leafUuid, false);
      });
      popover.appendChild(item);
    });

    // Toggle this branch menu and close menus belonging to other messages.
    badgeSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      // Close all other open popovers
      document.querySelectorAll('.branch-popover').forEach(p => {
        if (p !== popover) p.style.display = 'none';
      });
      popover.style.display = popover.style.display === 'none' ? 'block' : 'none';
    });

    // Clicking elsewhere on the document dismisses the branch menu.
    document.addEventListener('click', () => { popover.style.display = 'none'; }, { once: false });

    wrapper.appendChild(badgeSpan);
    wrapper.appendChild(popover);
    metaDiv.appendChild(wrapper);
  }

  messageDiv.appendChild(senderDiv);
  messageDiv.appendChild(contentDiv);
  messageDiv.appendChild(metaDiv);

  return messageDiv;
}

function renderMessageContent(message) {
  // Convert each supported content block into HTML, then append any attached images.
  let html = '';

  // Content blocks may contain text, tool calls, or tool results in export order.
  if (message.content && Array.isArray(message.content)) {
    for (const block of message.content) {
      if (block.type === 'text') {
        html += renderTextContent(block);
      } else if (block.type === 'tool_use') {
        html += renderToolUse(block);
      } else if (block.type === 'tool_result') {
        html += renderToolResult(block);
      }
    }
  }

  // Image files are rendered after content blocks, matching the export structure.
  if (message.files && Array.isArray(message.files)) {
    for (const file of message.files) {
      if (file.file_kind === 'image') {
        html += renderImageFile(file);
      }
    }
  }

  return html || '<p>(empty message)</p>';
}

function renderTextContent(block) {
  // Send text through the markdown renderer while ignoring empty text blocks.
  if (!block.text) return '';
  return markdownToHtml(block.text);
}

function renderToolUse(block) {
  // Render a tool invocation as a collapsible panel so large inputs stay readable.
  const name = escapeHtml(block.name || 'Tool');
  const integration = escapeHtml(block.integration_name || '');
  const message = escapeHtml(block.message || '');
  const input = JSON.stringify(block.input || {}, null, 2);

  return `<details class="tool-block tool-use">
    <summary>
      <span class="tool-name">${name}</span>
      ${integration ? `<span class="tool-integration">${integration}</span>` : ''}
      ${message ? `<span class="tool-message">${message}</span>` : ''}
    </summary>
    <pre class="tool-input">${escapeHtml(input)}</pre>
  </details>`;
}

function renderToolResult(block) {
  // Use specialized cards for known integrations and a generic collapsible panel
  // for every other tool result.
  const toolName = block.name || 'Result';

  if (toolName === 'web_fetch') {
    return renderWebFetchResult(block);
  }

  if (toolName === 'web_search') {
    return renderWebSearchResult(block);
  }

  if (toolName === 'message_compose_v1') {
    return renderMessageComposeResult(block);
  }

  const name = escapeHtml(toolName);
  const message = escapeHtml(block.message || '');
  const isError = block.is_error || false;
  let outputText = '';

  if (block.content) {
    if (Array.isArray(block.content)) {
      for (const item of block.content) {
        if (item.type === 'text' && item.text) {
          outputText += item.text;
        }
      }
    } else if (typeof block.content === 'string') {
      outputText = block.content;
    }
  } else if (block.display_content) {
    if (Array.isArray(block.display_content)) {
      outputText = block.display_content.map(item =>
        typeof item === 'string' ? item : JSON.stringify(item)
      ).join('\n');
    } else {
      outputText = String(block.display_content);
    }
  }

  const errorClass = isError ? 'tool-error' : '';
  const messageText = message || (outputText ? outputText.substring(0, 100) : '');

  return `<details class="tool-block tool-result ${errorClass}">
    <summary>
      <span class="tool-name">Result: ${name}</span>
      ${messageText ? `<span class="tool-message">${messageText}</span>` : ''}
    </summary>
    <pre class="tool-output">${escapeHtml(outputText)}</pre>
  </details>`;
}

function renderWebFetchResult(block) {
  // Turn a successful web fetch into a link card; display a compact error otherwise.
  const isError = block.is_error || false;
  const dc = block.display_content;
  const link = dc && dc.link ? dc.link : null;

  if (isError || !link) {
    const errMsg = escapeHtml(block.message || 'Failed to fetch');
    return `<div class="web-fetch-error">&#9888; ${errMsg}</div>`;
  }

  const title = escapeHtml(link.title || link.url || '');
  const url = escapeHtml(link.url || '');
  const iconUrl = escapeHtml(link.icon_url || '');
  const faviconHtml = iconUrl
    ? `<img class="web-fetch-favicon" src="${iconUrl}" alt="" onerror="this.style.display='none'">`
    : '<span style="font-size:14px">&#127760;</span>';

  return `<a class="web-fetch-card" href="${url}" target="_blank" rel="noopener">
    ${faviconHtml}
    <div class="web-fetch-info">
      <div class="web-fetch-title">${title}</div>
      <div class="web-fetch-url">${url}</div>
    </div>
  </a>`;
}

function renderWebSearchResult(block) {
  // Extract knowledge items with URLs and present each result as an external link.
  const items = (block.content || []).filter(item => item.type === 'knowledge' && item.url);
  if (items.length === 0) {
    return `<div class="web-fetch-error">&#9888; No search results</div>`;
  }

  const links = items.map(item => {
    const title = escapeHtml(item.title || item.url);
    const url = escapeHtml(item.url);
    const favicon = item.metadata && item.metadata.favicon_url
      ? `<img class="web-search-favicon" src="${escapeHtml(item.metadata.favicon_url)}" alt="" onerror="this.style.display='none'">`
      : '<span style="font-size:12px">&#127760;</span>';
    return `<a class="web-search-result" href="${url}" target="_blank" rel="noopener">
      ${favicon}
      <div class="web-search-result-info">
        <div class="web-search-result-title">${title}</div>
        <div class="web-search-result-url">${url}</div>
      </div>
    </a>`;
  }).join('');

  return `<div class="web-search-results">${links}</div>`;
}

function renderMessageComposeResult(block) {
  // Parse the tool's JSON text and display its summary plus message variants.
  let parsed = null;
  if (block.content && Array.isArray(block.content)) {
    for (const item of block.content) {
      if (item.type === 'text' && item.text) {
        try { parsed = JSON.parse(item.text); } catch (e) {}
        break;
      }
    }
  }

  if (!parsed) {
    return `<div class="compose-block"><div class="compose-header">Message</div><div class="compose-variant"><div class="compose-body">(no content)</div></div></div>`;
  }

  const summaryTitle = escapeHtml(parsed.summary_title || 'Message');
  const variants = parsed.variants || [];

  let variantsHtml = '';
  for (const v of variants) {
    const subject = v.subject ? `<div class="compose-subject">${escapeHtml(v.subject)}</div>` : '';
    const body = escapeHtml(v.body || '');
    variantsHtml += `<div class="compose-variant">${subject}<div class="compose-body">${body}</div></div>`;
  }

  return `<div class="compose-block">
    <div class="compose-header">${summaryTitle}</div>
    ${variantsHtml}
  </div>`;
}

function renderImageFile(file) {
  // Render an image thumbnail when available and fall back to its filename otherwise.
  const fileName = escapeHtml(file.file_name || 'image');
  const thumbnailUrl = file.thumbnail_url || '';

  if (!thumbnailUrl) {
    return `<div class="file-placeholder">${fileName}</div>`;
  }

  return `<img
    class="file-image"
    src="${escapeHtml(thumbnailUrl)}"
    alt="${fileName}"
    onerror="this.replaceWith(Object.assign(document.createElement('div'), {className: 'file-placeholder', textContent: '${escapeHtml(fileName)}'}));"
  >`;
}

function markdownToHtml(text) {
  // Convert the limited markdown supported by this viewer into escaped HTML.
  // Escaping happens first so user-provided text cannot be interpreted as markup.
  text = escapeHtml(text);

  // Line-by-line parsing makes block constructs such as lists and code fences explicit.
  const lines = text.split('\n');
  let html = '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Horizontal rule
    if (line.trim() === '---') {
      html += '<hr>';
      i++;
      continue;
    }

    // Unordered list
    if (/^[\s]*([-*])\s/.test(line)) {
      const listHtml = parseUnorderedList(lines, i);
      html += listHtml.html;
      i = listHtml.nextIndex;
      continue;
    }

    // Ordered list
    if (/^[\s]*\d+\.\s/.test(line)) {
      const listHtml = parseOrderedList(lines, i);
      html += listHtml.html;
      i = listHtml.nextIndex;
      continue;
    }

    // Headers
    const headerMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const headerText = processInlineMarkdown(headerMatch[2]);
      html += `<h${level}>${headerText}</h${level}>`;
      i++;
      continue;
    }

    // Fenced code blocks
    if (line.trim().startsWith('```')) {
      const codeHtml = parseCodeBlock(lines, i);
      html += codeHtml.html;
      i = codeHtml.nextIndex;
      continue;
    }

    // Paragraph (non-empty lines)
    if (line.trim().length > 0) {
      const paragraph = processInlineMarkdown(line);
      html += `<p>${paragraph}</p>`;
      i++;
      continue;
    }

    // Empty lines
    i++;
  }

  return html;
}

function parseUnorderedList(lines, startIndex) {
  // Consume consecutive unordered-list lines and return the next unprocessed index.
  let html = '<ul>';
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/^[\s]*([-*])\s+(.+)$/);

    if (!match) break;

    const itemText = processInlineMarkdown(match[2]);
    html += `<li>${itemText}</li>`;
    i++;
  }

  html += '</ul>';
  return { html, nextIndex: i };
}

function parseOrderedList(lines, startIndex) {
  // Consume consecutive ordered-list lines and return the next unprocessed index.
  let html = '<ol>';
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/^[\s]*\d+\.\s+(.+)$/);

    if (!match) break;

    const itemText = processInlineMarkdown(match[1]);
    html += `<li>${itemText}</li>`;
    i++;
  }

  html += '</ol>';
  return { html, nextIndex: i };
}

function parseCodeBlock(lines, startIndex) {
  // Collect code until the closing fence and preserve its optional language class.
  const openLine = lines[startIndex];
  const langMatch = openLine.match(/```(\w*)/);
  const lang = langMatch ? langMatch[1] : '';
  let codeLines = [];
  let i = startIndex + 1;

  while (i < lines.length) {
    if (lines[i].trim().startsWith('```')) {
      break;
    }
    codeLines.push(lines[i]);
    i++;
  }

  const codeText = codeLines.join('\n');
  const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : '';
  const html = `<pre><code${langClass}>${escapeHtml(codeText)}</code></pre>`;

  return { html, nextIndex: i + 1 };
}

function processInlineMarkdown(text) {
  // Process inline markdown: bold, italic, inline code, links
  // Order matters: process code first (to avoid processing markdown inside code)

  // Inline code: `code`
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold: **text**
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  // Italic: *text* (but not ** which is bold)
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Links: [text](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

  return text;
}

// Escape characters that could otherwise be interpreted as HTML when content is
// inserted with innerHTML or included in generated markup attributes.
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, (char) => map[char]);
}
