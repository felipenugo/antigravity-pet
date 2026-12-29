// Tool-call classification and human-friendly summaries for the pet UI.

/** Tools that never mutate anything: auto-allowed in Smart gate mode. */
export const READ_ONLY_TOOLS = new Set([
  'read_file',
  'view_file',
  'view_file_outline',
  'view_code_item',
  'grep_search',
  'find_by_name',
  'list_dir',
  'search_web',
  'read_url_content',
  'list_resources',
  'read_resource',
  'list_plugin_accounts',
  'search_marketplace',
  'update_focus',
  'update_steps',
  'manage_task',
  'manage_subagents',
  'schedule',
  'send_message',
]);

const MAX_ARG_STRING = 1200;

function truncate(str, max = 96) {
  if (typeof str !== 'string') return '';
  const single = str.replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

function baseName(filePath) {
  if (typeof filePath !== 'string' || !filePath) return '';
  return filePath.split(/[\\/]/).pop() || filePath;
}

/**
 * Shrink tool args before they travel over SSE: `write_file` content can be megabytes.
 * Keeps the shape, truncates long strings, and caps nesting.
 */
export function sanitizeArgs(value, depth = 0) {
  if (value == null) return value;
  if (typeof value === 'string') {
    return value.length > MAX_ARG_STRING
      ? `${value.slice(0, MAX_ARG_STRING)}… (+${value.length - MAX_ARG_STRING} chars)`
      : value;
  }
  if (typeof value !== 'object') return value;
  if (depth >= 3) return Array.isArray(value) ? `[${value.length} items]` : '{…}';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeArgs(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value).slice(0, 30)) {
    out[k] = sanitizeArgs(v, depth + 1);
  }
  return out;
}

/**
 * Turn an Antigravity tool call into a short label, a detail line and an icon category.
 * @param {string} name
 * @param {Record<string, any>} [args]
 */
export function summarizeTool(name, args = {}) {
  const toolName = String(name || 'tool');
  /** @type {Record<string, any>} */
  const a = args && typeof args === 'object' ? args : {};
  const file = baseName(a.Path || a.TargetFile || a.AbsolutePath || '');

  switch (toolName) {
    case 'run_command': {
      const summary = a.toolSummary || '';
      return {
        label: summary ? truncate(summary, 44) : 'Running a command',
        detail: truncate(a.CommandLine || '', 400),
        icon: 'terminal',
      };
    }
    case 'write_file':
      return { label: file ? `Writing ${file}` : 'Writing a file', detail: a.Path || '', icon: 'pencil' };
    case 'edit_file':
    case 'replace_file_content':
    case 'multi_replace_file_content':
      return {
        label: file ? `Editing ${file}` : 'Editing a file',
        detail: a.Path || a.TargetFile || '',
        icon: 'pencil',
      };
    case 'read_file':
    case 'view_file':
      return {
        label: file ? `Reading ${file}` : 'Reading a file',
        detail: a.Path || a.AbsolutePath || '',
        icon: 'search',
      };
    case 'search_web':
      return {
        label: a.query ? `Searching “${truncate(a.query, 30)}”` : 'Searching the web',
        detail: a.query || '',
        icon: 'globe',
      };
    case 'grep_search':
    case 'find_by_name':
    case 'list_dir':
      return { label: 'Exploring the workspace', detail: truncate(JSON.stringify(a), 200), icon: 'search' };
    case 'call_mcp_tool':
      return {
        label: `Using ${truncate(a.ToolName || a.ServerName || 'an MCP tool', 32)}`,
        detail: `${a.ServerName || ''}${a.ToolName ? ` → ${a.ToolName}` : ''}`,
        icon: 'plug',
      };
    case 'invoke_subagent':
      return {
        label: a.Role ? `Delegating to ${truncate(a.Role, 28)}` : 'Starting a subagent',
        detail: truncate(a.Prompt || '', 300),
        icon: 'sparkle',
      };
    case 'run_workflow':
      return { label: 'Running a workflow', detail: truncate(a.Description || '', 200), icon: 'sparkle' };
    case 'update_steps':
    case 'update_focus':
      return { label: 'Planning', detail: truncate(a.focus || '', 200), icon: 'sparkle' };
    default:
      return {
        label: truncate(toolName.replaceAll('_', ' '), 40),
        detail: truncate(JSON.stringify(a), 240),
        icon: 'wrench',
      };
  }
}
