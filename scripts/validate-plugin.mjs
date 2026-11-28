#!/usr/bin/env node
/**
 * Static manifest, voice pack, security & mock-HTTP Cordis lifecycle test suite for `dsh-pet-mihoyo`.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MENU_LABELS,
  apply,
  dispatchMihoyoMenuEvent,
  name as pluginName,
  playKleeOnboardingWelcome,
} from '../index.js';
import { MIHOYO_IDS, STARTER_IDS, syncMihoyoToDshPet } from '../src/installer.mjs';
import { readVoiceMuted, resolveVoiceClipPath, toggleVoiceMuted } from '../src/voice-player.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runIntegration = process.argv.includes('--test');

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
assert.equal(pkg.name, 'dsh-pet-mihoyo');
assert.equal(pluginName, 'dsh-pet-mihoyo');
assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');

const patchTxt = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8');
assert.match(patchTxt, /^\s*-\s*id:\s*dsh-pet-mihoyo\s*$/m, 'cordis.patch.yml - id line must have no trailing comment');

assert.deepEqual(STARTER_IDS, ['klee']);
assert.deepEqual(MIHOYO_IDS, ['klee', 'klee-witch']);
assert.ok(existsSync(join(ROOT, 'icon.png')), 'Missing icon.png');

const margins = new Set();
for (const id of MIHOYO_IDS) {
  const cfgPath = join(ROOT, 'pet', `${id}-config.json`);
  const avPath = join(ROOT, 'pet', `${id}-avatar.png`);
  assert.ok(existsSync(cfgPath), `Missing ${id}-config.json`);
  assert.ok(existsSync(avPath), `Missing ${id}-avatar.png`);
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  assert.equal(cfg.pets[0].id, id);
  assert.equal(cfg.pets[0].display, id === 'klee' ? 'both' : 'none');
  margins.add(cfg.pets[0].position.marginX);
}
assert.equal(margins.size, MIHOYO_IDS.length, 'Distinct marginX required');

// Verify bundled Klee MP3 voice clips
const voiceFiles = readdirSync(join(ROOT, 'pet', 'klee-voices')).filter((f) => f.endsWith('.mp3'));
assert.ok(voiceFiles.length >= 14, `Expected >= 14 bundled voice clips, found ${voiceFiles.length}`);
assert.ok(resolveVoiceClipPath('welcome-1').endsWith('welcome-1.mp3'));
assert.ok(resolveVoiceClipPath('jumpy-dumpty').endsWith('jumpy-dumpty.mp3'));

// Security & hygiene scan
function walk(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(ent.name)) continue;
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const RE_SECRET = new RegExp('s' + 'k-(?:sp|ws)-[A-Za-z0-9]{10,}|npm_[A-Za-z0-9]{12,}');
const RE_USER_PATH = new RegExp('c:[/\\\\]us' + 'ers[/\\\\]linyu', 'i');
const TEXT_EXTS = new Set(['.js', '.mjs', '.json', '.md', '.yml', '.yaml', '.ps1', '.sh']);
for (const f of walk(ROOT)) {
  if (f === fileURLToPath(import.meta.url)) continue;
  if (!TEXT_EXTS.has(extname(f).toLowerCase())) continue;
  const txt = readFileSync(f, 'utf8');
  assert.ok(!RE_SECRET.test(txt), `Secret leak in ${f}`);
  assert.ok(!RE_USER_PATH.test(txt), `Personal path leak in ${f}`);
  assert.ok(!/\u6b27\u5c3c\u9171|\u8001\u516c|\u8001\u5a46/.test(txt), `Chat honorific leak in ${f}`);
  assert.ok(!/cyvaleth|gp-studio|\u5915\u5fae\u9ece/i.test(txt), `Brand isolation leak in ${f}`);
}

console.log(`✅ Static manifest, ${voiceFiles.length} voice MP3s & security scan passed.`);

if (runIntegration) {
  const tmpHome = mkdtempSync(join(tmpdir(), 'dsh-mihoyo-test-'));
  try {
    const syncRes = syncMihoyoToDshPet({ dshHome: tmpHome, force: true });
    assert.equal(syncRes.count, 2);

    // Test voice mute toggle persistence
    assert.equal(readVoiceMuted(syncRes.dshPetRoot), false);
    assert.equal(toggleVoiceMuted(syncRes.dshPetRoot), true);
    assert.equal(readVoiceMuted(syncRes.dshPetRoot), true);
    assert.equal(toggleVoiceMuted(syncRes.dshPetRoot), false);

    // Mock dsh-pet HTTP endpoint to verify onboarding + menu event dispatch
    const calls = [];
    const srv = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        calls.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
        if (req.url.endsWith('/state')) {
          res.end(
            JSON.stringify({
              sections: { pets: { pets: { klee: { display: 'both' }, 'klee-witch': { display: 'none' } } } },
            }),
          );
          return;
        }
        res.end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const ep = { origin: `http://127.0.0.1:${port}`, token: '' };

    try {
      const ob1 = await playKleeOnboardingWelcome(ep, syncRes.dshPetRoot, {
        markOnboarded: true,
        initialDelayMs: 0,
        stepIntervalMs: 0,
        enableVoice: false,
      });
      assert.equal(ob1.played, true);
      const ob2 = await playKleeOnboardingWelcome(ep, syncRes.dshPetRoot, {
        markOnboarded: true,
        initialDelayMs: 0,
        stepIntervalMs: 0,
        enableVoice: false,
      });
      assert.equal(ob2.played, false);

      await dispatchMihoyoMenuEvent(
        ep,
        { petId: 'klee', label: MENU_LABELS[1] },
        syncRes.dshPetRoot,
        { enableVoice: false },
      );
      assert.ok(calls.some((c) => c.url.includes('/broadcast?pet=klee') && c.body?.text?.includes('蹦蹦炸弹')));

      let cleanDispose = null;
      apply({ effect: (fn) => (cleanDispose = fn()), logger: console }, { dshHome: tmpHome, enableDirector: false });
      if (typeof cleanDispose === 'function') cleanDispose();
    } finally {
      await new Promise((r) => srv.close(r));
    }
    console.log('✅ Integration & Cordis lifecycle tests passed 100%!');
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
  }
}
