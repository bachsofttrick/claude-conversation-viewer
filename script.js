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

// Button click to open file dialog
loadButton.addEventListener('click', () => {
  fileInput.click();
});

// File input change (user selected file)
fileInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (file) {
    handleFileLoad(file);
  }
});

// Drag and drop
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

// Handle file load
function handleFileLoad(file) {
  const reader = new FileReader();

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

  // Build module-level maps
  _messageMap = new Map();
  for (const message of data.chat_messages) {
    _messageMap.set(message.uuid, message);
  }

  _childrenMap = new Map();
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
  // DFS following the most recent (last) child to find the deepest leaf
  let uuid = startUuid;
  while (true) {
    const children = _childrenMap.get(uuid) || [];
    if (children.length === 0) return uuid;
    uuid = children[children.length - 1];
  }
}

function renderThread(leafUuid, autoScroll = true) {
  chatArea.innerHTML = '';

  const rootUuid = '00000000-0000-4000-8000-000000000000';
  const canonicalThread = [];
  const canonicalPath = new Set();
  let currentUuid = leafUuid;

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

    children.forEach((childUuid, i) => {
      const childMsg = _messageMap.get(childUuid);
      if (!childMsg) return;
      const leafUuid = findLeaf(childUuid);
      const isActive = canonicalPath.has(childUuid);
      const item = document.createElement('div');
      item.className = 'branch-option' + (isActive ? ' branch-option-active' : '');
      item.textContent = getTextSnippet(childMsg);
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.style.display = 'none';
        renderThread(leafUuid, false);
      });
      popover.appendChild(item);
    });

    badgeSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      // Close all other open popovers
      document.querySelectorAll('.branch-popover').forEach(p => {
        if (p !== popover) p.style.display = 'none';
      });
      popover.style.display = popover.style.display === 'none' ? 'block' : 'none';
    });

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
  let html = '';

  // Process content array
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

  // Process files array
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
  if (!block.text) return '';
  return markdownToHtml(block.text);
}

function renderToolUse(block) {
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
  // HTML escape first
  text = escapeHtml(text);

  // Split into lines for list and block processing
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

// Helper: escape HTML entities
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
