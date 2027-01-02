// Thin HTTP+JSON client for the local Antigravity Language Server ConversationService.

const CONNECT_VERSION = '1';

function buildHeaders(csrfToken) {
  return {
    'Content-Type': 'application/json',
    'Connect-Protocol-Version': CONNECT_VERSION,
    'x-antigravity-csrf-token': csrfToken,
  };
}

function isUsable(ls, fetchImpl) {
  return Boolean(ls?.address && ls?.csrfToken && typeof fetchImpl === 'function');
}

function isQuotaMessage(status, code, message) {
  return (
    status === 429 ||
    /(resource_exhausted|quota|credit|token.?budget|rate.?limit|billing|insufficient|exhausted|usage.?limit)/i.test(
      `${code} ${message}`,
    )
  );
}

async function readErrorDetails(res) {
  let raw = '';
  /** @type {any} */
  let parsed = null;
  try {
    if (typeof res.text === 'function') {
      raw = (await res.text()).trim();
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          // plain-text error body
        }
      }
    } else if (typeof res.json === 'function') {
      parsed = await res.json();
    }
  } catch {
    // ignore unreadable error body
  }
  const code = String(parsed?.code || parsed?.error?.status || '');
  const message = String(parsed?.message || parsed?.error?.message || parsed?.error || raw || '')
    .trim()
    .slice(0, 300);
  return { code, message };
}

/**
 * Create a new Antigravity conversation and optionally submit its first prompt.
 * Omits `projectId` when unset or `"outside-of-project"`, and retries once without
 * `projectId` if the Language Server rejects the first request.
 * @param {import('../types.d.ts').LsEnv} ls
 * @param {{ text: string, title?: string, fetchImpl?: typeof globalThis.fetch }} opts
 */
export async function createConversation(ls, opts) {
  const { text, title = '', fetchImpl = globalThis.fetch } = opts;
  if (!isUsable(ls, fetchImpl)) return { ok: false, reason: 'unavailable' };

  const post = async (includeProject) => {
    const body = { title: title || '', prompt: [{ text }] };
    if (includeProject && ls.projectId && ls.projectId !== 'outside-of-project') {
      body.projectId = ls.projectId;
    }
    const res = await fetchImpl(`http://${ls.address}/product.v1.ConversationService/CreateConversation`, {
      method: 'POST',
      headers: buildHeaders(ls.csrfToken),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    return { res, sentProject: Boolean(body.projectId) };
  };

  try {
    let { res, sentProject } = await post(true);
    if (!res.ok && sentProject) ({ res } = await post(false));
    if (!res.ok) {
      const { code, message } = await readErrorDetails(res);
      return {
        ok: false,
        status: res.status,
        reason: isQuotaMessage(res.status, code, message) ? 'quota_exceeded' : 'api_error',
        code,
        message,
      };
    }
    const data = await res.json();
    const id = data?.conversation?.id || '';
    return id ? { ok: true, id } : { ok: false, reason: 'missing_id' };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

/**
 * Fetch metadata for a single conversation (used for refreshing auto-generated titles).
 * @param {import('../types.d.ts').LsEnv} ls
 * @param {{ conversationId: string, fetchImpl?: typeof globalThis.fetch }} opts
 */
export async function getConversation(ls, opts) {
  const { conversationId, fetchImpl = globalThis.fetch } = opts;
  if (!isUsable(ls, fetchImpl) || !conversationId) return null;
  try {
    const res = await fetchImpl(`http://${ls.address}/product.v1.ConversationService/GetConversation`, {
      method: 'POST',
      headers: buildHeaders(ls.csrfToken),
      body: JSON.stringify({ conversationId }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const conv = data?.conversation || data;
    return {
      id: conv?.id || conversationId,
      title: conv?.annotations?.title || conv?.state?.summary || '',
      runState: conv?.state?.runState || '',
    };
  } catch {
    return null;
  }
}

/**
 * List recent interactive Antigravity conversations (non-archived).
 * @param {import('../types.d.ts').LsEnv} ls
 * @param {{ pageSize?: number, fetchImpl?: typeof globalThis.fetch }} [opts]
 * @returns {Promise<import('../types.d.ts').ConversationSummary[]>}
 */
export async function listConversations(ls, { pageSize = 18, fetchImpl = globalThis.fetch } = {}) {
  if (!isUsable(ls, fetchImpl)) return [];
  try {
    const res = await fetchImpl(`http://${ls.address}/product.v1.ConversationService/ListConversations`, {
      method: 'POST',
      headers: buildHeaders(ls.csrfToken),
      body: JSON.stringify({ pageSize: Math.min(Math.max(1, Number(pageSize) || 18), 50), includeArchived: false }),
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.conversations) ? data.conversations : [];
    return items
      .filter((c) => c && typeof c.id === 'string' && c.id)
      .map((c) => ({
        id: c.id,
        title: c?.annotations?.title || c?.state?.summary || 'Untitled conversation',
        runState: c?.state?.runState || 'RUN_STATE_IDLE',
        updatedAt: c?.state?.updateTime || '',
      }));
  } catch {
    return [];
  }
}
