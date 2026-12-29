import fs from 'node:fs';
import path from 'node:path';
import { getCodexPetsDir, getCustomPetsDir, readJsonSafe } from './paths.mjs';

export const BUILTIN_PETS = Object.freeze([
  {
    id: 'astro',
    name: 'Astro-Neko',
    description: 'Zero-gravity space cat with cosmic visor.',
    source: 'builtin',
  },
  {
    id: 'nova',
    name: 'Nova Fox',
    description: 'Warm coral fennec fox with a starry indigo scarf.',
    source: 'builtin',
  },
  {
    id: 'bit',
    name: 'Byte Owl',
    description: 'Cozy mint owl with round glasses and headphones.',
    source: 'builtin',
  },
]);

const ALLOWED_EXTS = new Map([
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
]);

function isValidPetId(id) {
  return typeof id === 'string' && /^[\w.-]{1,64}$/.test(id) && !id.includes('..');
}

function scanSpritesheetDir(baseDir, source) {
  const out = [];
  if (!baseDir || !fs.existsSync(baseDir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folder = path.resolve(baseDir, entry.name);
    const metaPath = path.join(folder, 'pet.json');
    const meta = readJsonSafe(metaPath, null);
    if (!meta || typeof meta !== 'object') continue;

    const rawId = typeof meta.id === 'string' && isValidPetId(meta.id) ? meta.id : entry.name;
    if (!isValidPetId(rawId)) continue;
    const relSprite = typeof meta.spritesheetPath === 'string' ? meta.spritesheetPath : '';
    if (!relSprite) continue;

    const resolved = path.resolve(folder, relSprite);
    const prefix = folder.endsWith(path.sep) ? folder : `${folder}${path.sep}`;
    if (!resolved.startsWith(prefix)) continue;

    const ext = path.extname(resolved).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) continue;
    if (!fs.existsSync(resolved)) continue;

    const spriteVersion = Number(meta.spriteVersionNumber) === 2 ? 2 : 1;
    out.push({
      id: `${source}:${rawId}`,
      name: typeof meta.displayName === 'string' && meta.displayName.trim() ? meta.displayName.trim() : rawId,
      description: typeof meta.description === 'string' ? meta.description.trim() : '',
      source,
      format: 'codex-sheet',
      spriteVersion,
      cellWidth: Number(meta.cellWidth) || 192,
      cellHeight: Number(meta.cellHeight) || 208,
      filePath: resolved,
      contentType: ALLOWED_EXTS.get(ext),
    });
  }
  return out;
}

/**
 * List built-in pixel pets plus any valid custom or Codex spritesheets.
 * Internal `filePath` is stripped from the public catalog objects.
 */
export function listPets(dirs = {}) {
  const customDir = dirs.customDir ?? getCustomPetsDir();
  const codexDir = dirs.codexDir ?? getCodexPetsDir();
  const discovered = [
    ...scanSpritesheetDir(customDir, 'custom'),
    ...scanSpritesheetDir(codexDir, 'codex'),
  ];
  return [
    ...BUILTIN_PETS.map((p) => ({ ...p, format: 'builtin' })),
    ...discovered.map(({ filePath: _omit, contentType: _omitType, ...pub }) => pub),
  ];
}

/**
 * Resolve a spritesheet pet ID (`custom:foo` or `codex:bar`) to its validated absolute file path.
 * Strictly guards against path traversal.
 */
export function resolvePetSprite(petId, dirs = {}) {
  if (typeof petId !== 'string') return null;
  let all = [];
  if (petId.startsWith('custom:')) {
    all = scanSpritesheetDir(dirs.customDir ?? getCustomPetsDir(), 'custom');
  } else if (petId.startsWith('codex:')) {
    all = scanSpritesheetDir(dirs.codexDir ?? getCodexPetsDir(), 'codex');
  } else {
    return null;
  }
  const found = all.find((p) => p.id === petId);
  if (!found) return null;
  return {
    filePath: found.filePath,
    contentType: found.contentType,
  };
}
