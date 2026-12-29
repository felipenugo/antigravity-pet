// Strict zero-dependency validator for Google Antigravity plugin & Marketplace rules.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_PLUGIN_KEYS = new Set([
  '$schema',
  'name',
  'displayName',
  'version',
  'description',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled',
]);
const ALLOWED_LOGO_EXTS = new Set(['.png', '.svg', '.jpg', '.jpeg', '.webp']);
const FLAT_HOOK_EVENTS = new Set(['SessionStart', 'PreInvocation', 'PostInvocation', 'Stop']);
const GROUPED_HOOK_EVENTS = new Set(['PreToolUse', 'PostToolUse']);
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;
const MAX_APP_BYTES = 10 * 1024 * 1024;

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

function readJson(rel) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing required file: ${rel}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    fail(`Invalid JSON in ${rel}: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

// 1. plugin.json
const manifest = readJson('plugin.json');
if (manifest && typeof manifest === 'object') {
  for (const key of Object.keys(manifest)) {
    if (!ALLOWED_PLUGIN_KEYS.has(key)) fail(`plugin.json: unknown top-level key "${key}"`);
  }
  if (!KEBAB_RE.test(String(manifest.name || ''))) {
    fail(`plugin.json: "name" must be lowercase kebab-case (got "${manifest.name}")`);
  }
  if (!SEMVER_RE.test(String(manifest.version || ''))) {
    fail(`plugin.json: "version" must be semver (got "${manifest.version}")`);
  }
  if (typeof manifest.description !== 'string' || manifest.description.trim().length < 15) {
    fail('plugin.json: "description" must be a clear sentence (15+ chars)');
  }
  if (manifest.logo) {
    if (typeof manifest.logo !== 'string' || path.isAbsolute(manifest.logo) || /^https?:\/\//i.test(manifest.logo)) {
      fail('plugin.json: "logo" must be a relative local file path');
    } else {
      const ext = path.extname(manifest.logo).toLowerCase();
      if (!ALLOWED_LOGO_EXTS.has(ext)) fail(`plugin.json: unsupported logo extension "${ext}"`);
      if (!fs.existsSync(path.join(root, manifest.logo))) fail(`plugin.json: logo file not found: ${manifest.logo}`);
    }
  }
  if (Array.isArray(manifest.suggestedPrompts)) {
    if (manifest.suggestedPrompts.length > 3) warn('plugin.json: only the first 3 suggestedPrompts are shown');
    for (const p of manifest.suggestedPrompts) {
      if (typeof p !== 'string' || !p.trim()) fail('plugin.json: suggestedPrompts must contain non-empty strings');
    }
  }
  for (const field of ['homepage']) {
    if (manifest[field] && !String(manifest[field]).startsWith('https://')) {
      fail(`plugin.json: "${field}" must use https://`);
    }
  }
  const repoUrl = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url || '';
  if (repoUrl && !repoUrl.startsWith('https://')) fail('plugin.json: repository URL must use https://');
  if (manifest.author && typeof manifest.author === 'object' && manifest.author.url) {
    if (!String(manifest.author.url).startsWith('https://')) fail('plugin.json: author.url must use https://');
  }
  const pkg = readJson('package.json');
  if (pkg?.version && manifest.version !== pkg.version) {
    fail(`Version mismatch: plugin.json (${manifest.version}) !== package.json (${pkg.version})`);
  }
  const mcpPanelPath = path.join(root, 'src', 'mcp-app', 'panel.js');
  if (fs.existsSync(mcpPanelPath)) {
    const panelSrc = fs.readFileSync(mcpPanelPath, 'utf8');
    const verMatch = panelSrc.match(/new App\(\s*\{\s*name:\s*'Antigravity Pet',\s*version:\s*'([^']+)'/);
    if (verMatch && verMatch[1] !== manifest.version) {
      fail(`Version mismatch: src/mcp-app/panel.js (${verMatch[1]}) !== plugin.json (${manifest.version})`);
    }
  }
}

// 2. hooks.json (must sit at plugin root for native plugins)
const hooks = readJson('hooks.json');
if (hooks && typeof hooks === 'object') {
  for (const [hookName, spec] of Object.entries(hooks)) {
    if (!spec || typeof spec !== 'object') {
      fail(`hooks.json: hook "${hookName}" must be an object`);
      continue;
    }
    for (const [evt, entries] of Object.entries(spec)) {
      if (evt === 'enabled') continue;
      if (!Array.isArray(entries)) {
        fail(`hooks.json: ${hookName}.${evt} must be an array`);
        continue;
      }
      if (FLAT_HOOK_EVENTS.has(evt)) {
        for (const h of entries) {
          if (!h?.command || typeof h.command !== 'string')
            fail(`hooks.json: ${hookName}.${evt} handler missing command`);
          const m = String(h?.command || '').match(/\.\/([^\s"']+)/);
          if (m && !fs.existsSync(path.join(root, m[1]))) fail(`hooks.json: missing hook script ${m[1]}`);
        }
      } else if (GROUPED_HOOK_EVENTS.has(evt)) {
        for (const grp of entries) {
          if (!Array.isArray(grp?.hooks)) fail(`hooks.json: ${hookName}.${evt} entry must have a "hooks" array`);
          for (const h of grp?.hooks || []) {
            if (!h?.command || typeof h.command !== 'string')
              fail(`hooks.json: ${hookName}.${evt} handler missing command`);
            const m = String(h?.command || '').match(/\.\/([^\s"']+)/);
            if (m && !fs.existsSync(path.join(root, m[1]))) fail(`hooks.json: missing hook script ${m[1]}`);
          }
        }
      } else {
        fail(`hooks.json: unknown event "${evt}" in "${hookName}"`);
      }
    }
  }
}

// 3. mcp_config.json
const mcpCfg = readJson('mcp_config.json');
if (mcpCfg && typeof mcpCfg === 'object') {
  if (!mcpCfg.mcpServers || typeof mcpCfg.mcpServers !== 'object') {
    fail('mcp_config.json: missing "mcpServers" object');
  } else {
    for (const [srvName, srv] of Object.entries(mcpCfg.mcpServers)) {
      if (!srv?.command && !srv?.url && !srv?.serverUrl) {
        fail(`mcp_config.json: server "${srvName}" needs command or url`);
      }
      for (const arg of srv?.args || []) {
        if (typeof arg === 'string' && arg.startsWith('${PLUGIN_ROOT}/')) {
          const rel = arg.slice('${PLUGIN_ROOT}/'.length);
          if (!fs.existsSync(path.join(root, rel))) fail(`mcp_config.json: missing file ${rel}`);
        }
      }
    }
  }
}

// 4. skills/*/SKILL.md
const skillsDir = path.join(root, 'skills');
if (fs.existsSync(skillsDir)) {
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(skillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) {
      fail(`skills/${entry.name}: missing SKILL.md`);
      continue;
    }
    const text = fs.readFileSync(skillPath, 'utf8');
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm) {
      fail(`skills/${entry.name}/SKILL.md: missing valid YAML frontmatter`);
      continue;
    }
    const nameMatch = fm[1].match(/^name:\s*(.+)$/m);
    const descMatch = fm[1].match(/^description:\s*(.+)$/m);
    if (!nameMatch || nameMatch[1].trim() !== entry.name) {
      fail(`skills/${entry.name}/SKILL.md: frontmatter "name" must match directory "${entry.name}"`);
    }
    if (!descMatch || !descMatch[1].trim()) {
      fail(`skills/${entry.name}/SKILL.md: frontmatter "description" is required`);
    }
    if (/^\r?\n/.test(fm[1])) {
      warn(`skills/${entry.name}/SKILL.md: remove leading blank line in YAML frontmatter`);
    }
  }
}

// 5. MCP App bundle
const appHtml = path.join(root, 'mcp', 'app.html');
if (!fs.existsSync(appHtml)) {
  fail('mcp/app.html is missing — run `npm run build`');
} else {
  const bytes = fs.statSync(appHtml).size;
  if (bytes === 0 || bytes > MAX_APP_BYTES) {
    fail(`mcp/app.html size (${bytes} bytes) must be between 1 byte and ${MAX_APP_BYTES} bytes`);
  }
}

// 6. Marketplace metadata files
for (const doc of ['README.md', 'LICENSE', 'SECURITY.md']) {
  if (!fs.existsSync(path.join(root, doc))) warn(`Recommended file missing: ${doc}`);
}

for (const w of warnings) console.warn(`WARN  ${w}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`ERROR ${e}`);
  process.exit(1);
}
console.log(
  `Plugin validation passed (${manifest?.name} v${manifest?.version}): ${errors.length} errors, ${warnings.length} warnings.`,
);
