import { App, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Antigravity Pet', version: '2.10.0' }, {});
const root = document.getElementById('root');

let latest = null;
let busy = false;
let notice = '';
let noticeTimer = null;

function setNotice(msg) {
  notice = msg;
  render();
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice = '';
    render();
  }, 2400);
}

async function call(name, args = {}) {
  busy = true;
  render();
  try {
    const res = await app.callServerTool({ name, arguments: args });
    if (res?.structuredContent) latest = res.structuredContent;
    if (res?.isError) setNotice(res.content?.[0]?.text || 'Action failed');
  } catch (err) {
    setNotice(String(err?.message || err));
  } finally {
    busy = false;
    render();
  }
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

function render() {
  root.innerHTML = '';
  const online = Boolean(latest?.online);
  const st = latest?.state || null;
  const settings = st?.settings || {};
  const agg = st?.aggregate || { status: 'offline', statusText: 'Floating pet is closed' };
  const pets = latest?.pets || [
    { id: 'astro', name: 'Astro-Neko' },
    { id: 'nova', name: 'Nova Fox' },
    { id: 'bit', name: 'Byte Owl' },
  ];
  const shortcut = settings.shortcut || 'Alt+Shift+A';

  const header = el('header', { className: 'hdr' }, [
    el('div', { className: 'hdr-left' }, [
      el('span', { className: `dot ${online ? agg.status : 'offline'}` }),
      el('div', {}, [
        el('div', { className: 'title', text: 'Antigravity Pet' }),
        el('div', { className: 'subtitle', text: online ? agg.statusText : 'Offline — click Launch to start' }),
      ]),
    ]),
    el('button', {
      className: 'ghost-btn',
      text: 'Refresh',
      disabled: busy ? 'disabled' : null,
      onClick: () => call('pet_status'),
    }),
  ]);

  const primaryActions = el('div', { className: 'card row-wrap' }, [
    el('button', {
      className: 'primary-btn',
      text: online ? 'Show / Hide Pet' : 'Launch Floating Pet',
      disabled: busy ? 'disabled' : null,
      onClick: async () => {
        await call('pet_toggle', { action: online ? 'toggle' : 'show' });
        setNotice(online ? 'Toggled floating pet' : 'Launching pet…');
      },
    }),
    el('button', {
      className: 'secondary-btn',
      text: 'Run Demo',
      disabled: busy || !online ? 'disabled' : null,
      onClick: () => call('pet_demo'),
    }),
    el('span', { className: 'kbd', text: shortcut }),
  ]);

  const approvals = st?.pendingApprovals || [];
  let approvalCard = null;
  if (approvals.length > 0) {
    const first = approvals[0];
    approvalCard = el('section', { className: 'card approval' }, [
      el('div', { className: 'section-label', text: `Pending approval · ${first.toolName}` }),
      el('pre', { className: 'code', text: first.detail || first.label }),
      el('div', { className: 'btn-group' }, [
        el('button', {
          className: 'allow-btn',
          text: 'Allow',
          onClick: () => call('pet_approve', { id: first.id, action: 'allow' }),
        }),
        el('button', {
          className: 'secondary-btn',
          text: 'Always',
          onClick: () => call('pet_approve', { id: first.id, action: 'allow_session' }),
        }),
        el('button', {
          className: 'deny-btn',
          text: 'Deny',
          onClick: () => call('pet_approve', { id: first.id, action: 'deny' }),
        }),
      ]),
    ]);
  }

  const controlsCard = el('section', { className: 'card' }, [
    el('div', { className: 'section-label', text: 'Pet & Controls' }),
    el('div', { className: 'control-row' }, [
      el('span', { className: 'muted', text: 'Companion' }),
      el(
        'div',
        { className: 'pill-group' },
        pets.map((p) =>
          el('button', {
            className: `pill${settings.petId === p.id ? ' active' : ''}`,
            text: p.name,
            disabled: !online || busy ? 'disabled' : null,
            onClick: () => call('pet_configure', { petId: p.id }),
          }),
        ),
      ),
    ]),
    el('div', { className: 'control-row' }, [
      el('span', { className: 'muted', text: 'Approval Gate' }),
      el(
        'div',
        { className: 'pill-group' },
        ['auto', 'smart', 'all'].map((m) =>
          el('button', {
            className: `pill${settings.gateMode === m ? ' active' : ''}`,
            text: m.charAt(0).toUpperCase() + m.slice(1),
            disabled: !online || busy ? 'disabled' : null,
            onClick: () => call('pet_configure', { gateMode: m }),
          }),
        ),
      ),
    ]),
    el('div', { className: 'control-row' }, [
      el('span', { className: 'muted', text: 'Shortcut' }),
      el(
        'div',
        { className: 'pill-group' },
        [
          ['Alt+Shift+A', 'Alt+Shift+A'],
          ['Ctrl+Alt+P', 'Ctrl+Alt+P'],
          ['Alt+Shift+P', 'Alt+Shift+P'],
          ['', 'Off'],
        ].map(([val, label]) =>
          el('button', {
            className: `pill${(settings.shortcut ?? 'Alt+Shift+A') === val ? ' active' : ''}`,
            text: label,
            disabled: !online || busy ? 'disabled' : null,
            onClick: () => call('pet_configure', { shortcut: val }),
          }),
        ),
      ),
    ]),
    el('div', { className: 'control-row' }, [
      el('span', { className: 'muted', text: 'Sound Chimes' }),
      el('button', {
        className: `pill${!settings.muted ? ' active' : ''}`,
        text: settings.muted ? 'Muted' : 'Enabled',
        disabled: !online || busy ? 'disabled' : null,
        onClick: () => call('pet_configure', { muted: !settings.muted }),
      }),
    ]),
  ]);

  const sessions = st?.sessions || [];
  let sessionsCard = null;
  if (sessions.length > 0) {
    sessionsCard = el('section', { className: 'card' }, [
      el('div', { className: 'section-label', text: 'Active Sessions' }),
      ...sessions
        .slice(0, 5)
        .map((s) =>
          el('div', { className: 'session-item' }, [
            el('span', { className: `dot ${s.status}` }),
            el('div', { className: 'session-text' }, [
              el('div', { className: 'session-title', text: s.title || 'Antigravity' }),
              el('div', { className: 'muted-xs', text: s.statusText || s.status }),
            ]),
          ]),
        ),
    ]);
  }

  const footer = notice
    ? el('div', { className: 'notice', text: notice })
    : el('div', {
        className: 'hint',
        text: online
          ? 'Tip: Type /pet in chat or press ' + shortcut + ' anywhere.'
          : 'First time? Run `npx -y github:felipenugo/antigravity-pet` once to install & start the floating pet.',
      });

  root.append(header, primaryActions);
  if (approvalCard) root.append(approvalCard);
  root.append(controlsCard);
  if (sessionsCard) root.append(sessionsCard);
  root.append(footer);
}

// Register handlers BEFORE connect() per MCP Apps SDK lifecycle contract.
app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    latest = result.structuredContent;
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

render();

(async () => {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (app.getHostCapabilities()?.serverTools) {
    await call('pet_status');
  }
})();
