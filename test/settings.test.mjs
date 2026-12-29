import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/main/settings.mjs';

test('normalizeSettings returns defaults for empty input', () => {
  const s = normalizeSettings();
  assert.deepEqual(s, DEFAULT_SETTINGS);
});

test('normalizeSettings maps legacy skin key and legacy pet ids', () => {
  assert.equal(normalizeSettings({ skin: 'astroneko' }).petId, 'astro');
  assert.equal(normalizeSettings({ skin: 'lumi' }).petId, 'nova');
  assert.equal(normalizeSettings({ petId: 'ghosty' }).petId, 'bit');
  assert.equal(normalizeSettings({ petId: 'codex:sparky' }).petId, 'codex:sparky');
});

test('normalizeSettings rejects invalid gateMode, petId, and shortcut, allows empty shortcut', () => {
  const s = normalizeSettings({
    gateMode: 'unsafe',
    petId: '../etc/passwd',
    shortcut: 'invalid key!',
  });
  assert.equal(s.gateMode, DEFAULT_SETTINGS.gateMode);
  assert.equal(s.petId, DEFAULT_SETTINGS.petId);
  assert.equal(s.shortcut, DEFAULT_SETTINGS.shortcut);

  assert.equal(normalizeSettings({ shortcut: '' }).shortcut, '');
  assert.equal(normalizeSettings({ shortcut: 'Ctrl+Alt+P' }).shortcut, 'Ctrl+Alt+P');
});

test('normalizeSettings rounds valid anchors and rejects invalid ones', () => {
  assert.deepEqual(normalizeSettings({ anchor: { x: 100.6, y: 200.2 } }).anchor, { x: 101, y: 200 });
  assert.equal(normalizeSettings({ anchor: { x: Number.NaN, y: 10 } }).anchor, null);
  assert.equal(normalizeSettings({ anchor: 'bad' }).anchor, null);
});

test('normalizeSettings preserves valid booleans and ignores wrong types', () => {
  const s = normalizeSettings({
    muted: true,
    autoLaunch: 'yes',
    launchAtLogin: false,
    notifications: 1,
    lastQuitAt: 12345,
  });
  assert.equal(s.muted, true);
  assert.equal(s.autoLaunch, DEFAULT_SETTINGS.autoLaunch);
  assert.equal(s.launchAtLogin, false);
  assert.equal(s.notifications, DEFAULT_SETTINGS.notifications);
  assert.equal(s.lastQuitAt, 12345);
});
