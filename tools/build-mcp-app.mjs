import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'src/mcp-app/panel.js');
const outHtml = path.join(root, 'mcp/app.html');

const bundle = await Bun.build({
  entrypoints: [entry],
  target: 'browser',
  format: 'iife',
  minify: true,
});

if (!bundle.success) {
  for (const log of bundle.logs) console.error(log);
  process.exit(1);
}

const js = (await bundle.outputs[0].text()).replace(/<\/script>/gi, '<\\/script>');

const css = `
  :root { color-scheme: dark light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    background: var(--color-background-primary, #12141c);
    color: var(--color-text-primary, #eef1fa);
    font-family: var(--font-sans, 'Segoe UI', system-ui, sans-serif);
    font-size: 13px;
  }
  #root { max-width: 680px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  .hdr { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .hdr-left { display: flex; align-items: center; gap: 10px; }
  .title { font-weight: 700; font-size: 15px; }
  .subtitle { font-size: 12px; color: var(--color-text-secondary, #8f98b2); }
  .dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; background: #8f98b2; }
  .dot.idle, .dot.done { background: #34d399; }
  .dot.thinking { background: #a78bfa; }
  .dot.working { background: #6be7ff; }
  .dot.approval { background: #ffcb57; }
  .dot.error { background: #fb7185; }
  .dot.offline { background: #64748b; }
  .card {
    background: var(--color-background-secondary, rgba(255,255,255,0.04));
    border: 1px solid var(--color-border-primary, rgba(255,255,255,0.1));
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .card.approval { border-color: rgba(255,203,87,0.55); background: rgba(255,203,87,0.08); }
  .row-wrap { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px; }
  .section-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.6px; color: var(--color-text-secondary, #8f98b2); }
  .control-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
  .muted { color: var(--color-text-secondary, #8f98b2); font-size: 12px; }
  .muted-xs { color: var(--color-text-secondary, #8f98b2); font-size: 11px; }
  .pill-group { display: flex; flex-wrap: wrap; gap: 5px; }
  button {
    font: inherit;
    font-size: 12px;
    border-radius: 8px;
    cursor: pointer;
    border: 1px solid var(--color-border-primary, rgba(255,255,255,0.12));
    padding: 6px 11px;
    background: var(--color-background-tertiary, rgba(255,255,255,0.06));
    color: var(--color-text-primary, #eef1fa);
  }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .primary-btn { background: #6be7ff; color: #0b1624; font-weight: 700; border-color: transparent; }
  .secondary-btn, .ghost-btn { background: transparent; }
  .allow-btn { background: #34d399; color: #062a1d; font-weight: 700; border-color: transparent; }
  .deny-btn { background: #fb7185; color: #380710; font-weight: 700; border-color: transparent; }
  .pill { padding: 4px 9px; font-size: 11.5px; }
  .pill.active { background: #6be7ff; color: #0b1624; font-weight: 600; border-color: transparent; }
  .kbd {
    margin-left: auto;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 11px;
    padding: 4px 8px;
    border-radius: 6px;
    background: var(--color-background-tertiary, rgba(255,255,255,0.06));
    border: 1px solid var(--color-border-primary, rgba(255,255,255,0.12));
  }
  .code { margin: 0; padding: 8px; border-radius: 8px; background: rgba(0,0,0,0.28); font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; overflow-x: auto; white-space: pre-wrap; word-break: break-all; }
  .btn-group { display: flex; gap: 6px; }
  .session-item { display: flex; align-items: center; gap: 8px; }
  .session-title { font-size: 12.5px; font-weight: 600; }
  .notice { font-size: 12px; color: #34d399; }
  .hint { font-size: 11.5px; color: var(--color-text-secondary, #8f98b2); }
`;

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Antigravity Pet</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${js}</script>
  </body>
</html>
`;

fs.mkdirSync(path.dirname(outHtml), { recursive: true });
fs.writeFileSync(outHtml, html, 'utf8');
console.log(`Built ${path.relative(root, outHtml)} (${Buffer.byteLength(html)} bytes)`);
