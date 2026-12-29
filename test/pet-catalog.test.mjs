import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BUILTIN_PETS, listPets, resolvePetSprite } from '../src/main/pet-catalog.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-catalog-test-'));
}

test('listPets always includes the 3 built-in pixel pets', () => {
  const dir = makeTempDir();
  try {
    const pets = listPets({ customDir: path.join(dir, 'custom'), codexDir: path.join(dir, 'codex') });
    assert.equal(pets.length, BUILTIN_PETS.length);
    assert.deepEqual(
      pets.map((p) => p.id),
      ['astro', 'nova', 'bit'],
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('listPets discovers valid Codex v2 spritesheets and rejects path traversal', () => {
  const dir = makeTempDir();
  try {
    const codexDir = path.join(dir, 'codex');
    const goodDir = path.join(codexDir, 'sparky');
    fs.mkdirSync(goodDir, { recursive: true });
    fs.writeFileSync(path.join(goodDir, 'sheet.png'), Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(
      path.join(goodDir, 'pet.json'),
      JSON.stringify({
        id: 'sparky',
        displayName: 'Sparky',
        description: 'Test Codex pet',
        spriteVersionNumber: 2,
        spritesheetPath: 'sheet.png',
      }),
    );

    const evilDir = path.join(codexDir, 'evil');
    fs.mkdirSync(evilDir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'secret.png'), Buffer.from([1, 2, 3, 4]));
    fs.writeFileSync(
      path.join(evilDir, 'pet.json'),
      JSON.stringify({
        id: 'evil',
        displayName: 'Evil',
        spritesheetPath: '../../secret.png',
      }),
    );

    const pets = listPets({ customDir: path.join(dir, 'custom'), codexDir });
    const sparky = pets.find((p) => p.id === 'codex:sparky');
    assert.ok(sparky);
    assert.equal(sparky.name, 'Sparky');
    assert.equal(sparky.spriteVersion, 2);
    assert.equal(sparky.filePath, undefined, 'internal filePath must not leak');

    assert.equal(
      pets.find((p) => p.id === 'codex:evil'),
      undefined,
    );
    assert.equal(resolvePetSprite('codex:evil', { codexDir }), null);

    const resolved = resolvePetSprite('codex:sparky', { codexDir });
    assert.ok(resolved);
    assert.equal(resolved.contentType, 'image/png');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
