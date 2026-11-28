/**
 * Shared Pet Pack Installer, Async CDN Streamer, Voice Sync & Smart Config Merger for `dsh-pet-mihoyo`.
 *
 * - Unified HoYoverse / Genshin / HSR / ZZZ desktop pet expansion bundle for `dsh-pet` v0.4.3+.
 * - v1.0.0 ships Klee (`klee` Spark Knight starter + `klee-witch` Blossoming Starlight witch outfit)
 *   plus 14 adorable voice clips in `pet/klee-voices/*.mp3`.
 * - Preserves user-customized `display`, `size`, `position`, and custom drop-in voice files on updates.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_PACKS, ASSET_PACKS_VERSION } from './asset-packs.mjs';
import { extractPetTgzToPetDir } from './tar-extract.mjs';

export const STARTER_IDS = ['klee'];
export const EXTRA_MIHOYO_IDS = ['klee-witch'];
export const MIHOYO_IDS = [...STARTER_IDS, ...EXTRA_MIHOYO_IDS];

const HERE = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = resolve(HERE, '..');

const PRESERVED_USER_KEYS = [
  'display',
  'size',
  'position',
  'fixedEnabled',
  'whisperEnabled',
  'balanceEnabled',
  'workStatusEnabled',
];

export function resolveDshHomeDir(overrideHome = '') {
  if (overrideHome && overrideHome.trim()) return resolve(overrideHome.trim());
  if (process.env.DSH_HOME && process.env.DSH_HOME.trim()) return resolve(process.env.DSH_HOME.trim());

  const cwd = process.cwd();
  const normalized = cwd.replace(/\\/g, '/');
  const m = normalized.match(/^(.*)\/profiles\/[^/]+\/?$/);
  if (m && m[1]) {
    return resolve(m[1]);
  }
  return join(homedir(), '.dsh');
}

export function parseSelectedPets(raw = 'all') {
  const val = String(raw ?? 'all').trim().toLowerCase();
  if (!val || val === 'all') return [...MIHOYO_IDS];
  if (val === 'starter') return [...STARTER_IDS];
  const picked = val
    .split(',')
    .map((s) => s.trim())
    .filter((id) => MIHOYO_IDS.includes(id));
  return picked.length > 0 ? [...new Set(picked)] : [...MIHOYO_IDS];
}

function mergeConfigObjects(nextCfg, prevCfg) {
  const prevPet = Array.isArray(prevCfg?.pets) ? prevCfg.pets[0] : null;
  const nextPet = Array.isArray(nextCfg?.pets) ? nextCfg.pets[0] : null;
  if (prevPet && nextPet && prevPet.id === nextPet.id) {
    for (const key of PRESERVED_USER_KEYS) {
      if (prevPet[key] !== undefined) {
        nextPet[key] = prevPet[key];
      }
    }
  }
  return nextCfg;
}

export function mergeMihoyoConfigPreservingUserPrefs(srcConfigPath, dstConfigPath) {
  const nextCfg = JSON.parse(readFileSync(srcConfigPath, 'utf8'));
  if (existsSync(dstConfigPath)) {
    try {
      const prevCfg = JSON.parse(readFileSync(dstConfigPath, 'utf8'));
      mergeConfigObjects(nextCfg, prevCfg);
    } catch {
      // Corrupted previous file; overwrite cleanly
    }
  }
  writeFileSync(dstConfigPath, JSON.stringify(nextCfg, null, 2) + '\n', 'utf8');
}

async function mergeMihoyoConfigAsync(srcConfigPath, dstConfigPath) {
  const nextCfg = JSON.parse(await readFile(srcConfigPath, 'utf8'));
  if (existsSync(dstConfigPath)) {
    try {
      const prevCfg = JSON.parse(await readFile(dstConfigPath, 'utf8'));
      mergeConfigObjects(nextCfg, prevCfg);
    } catch {
      // Corrupted previous file; overwrite cleanly
    }
  }
  await writeFile(dstConfigPath, JSON.stringify(nextCfg, null, 2) + '\n', 'utf8');
}

async function syncBundledVoicesAsync(sourcePetDir, targetPetDir, force = false) {
  const srcVoices = join(sourcePetDir, 'klee-voices');
  if (!existsSync(srcVoices)) return;
  const dstVoices = join(targetPetDir, 'klee-voices');
  await mkdir(dstVoices, { recursive: true });
  for (const f of await readdir(srcVoices)) {
    const dst = join(dstVoices, f);
    if (force || !existsSync(dst)) {
      await copyFile(join(srcVoices, f), dst);
    }
  }
}

function syncBundledVoicesSync(sourcePetDir, targetPetDir, force = false) {
  const srcVoices = join(sourcePetDir, 'klee-voices');
  if (!existsSync(srcVoices)) return;
  const dstVoices = join(targetPetDir, 'klee-voices');
  mkdirSync(dstVoices, { recursive: true });
  for (const f of readdirSync(srcVoices)) {
    const dst = join(dstVoices, f);
    if (force || !existsSync(dst)) {
      cpSync(join(srcVoices, f), dst, { force: true });
    }
  }
}

function isPetMediaComplete(targetPetDir, id) {
  return (
    existsSync(join(targetPetDir, `${id}-config.json`)) &&
    existsSync(join(targetPetDir, `${id}-avatar.png`)) &&
    existsSync(join(targetPetDir, `${id}-animation`, '待机呼吸休闲.webm')) &&
    existsSync(join(targetPetDir, `${id}-animation`, '钻文件夹探头.webm')) &&
    existsSync(join(targetPetDir, `${id}-memes`, '元气问候.png'))
  );
}

async function fetchPackBufferWithFallback(pack, signal, logger) {
  let lastErr = null;
  for (const url of pack.urls) {
    if (signal?.aborted) throw new Error('Installation aborted');
    try {
      const timeoutSig = AbortSignal.timeout(120_000);
      const combinedSig = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
      const res = await fetch(url, {
        headers: { 'user-agent': 'dsh-pet-mihoyo-installer' },
        redirect: 'follow',
        signal: combinedSig,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${url}`);
      }
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    } catch (err) {
      lastErr = err;
      logger?.warn?.(
        `[dsh-pet-mihoyo] Mirror fallback for pack #${pack.id} (${url}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  throw lastErr ?? new Error(`All mirrors failed for asset pack #${pack.id}`);
}

export async function ensureMihoyoInstalledAsync({
  pets = 'all',
  dshHome = '',
  force = false,
  signal = undefined,
  logger = console,
  onBatchInstalled = undefined,
} = {}) {
  const pkgJson = JSON.parse(await readFile(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  const pkgVersion = String(pkgJson.version || '0.0.0');
  const selected = parseSelectedPets(pets);
  const homeDir = resolveDshHomeDir(dshHome);
  const dshPetRoot = join(homeDir, 'dsh-pet');
  const targetPetDir = join(dshPetRoot, 'pet');
  const sourcePetDir = join(PACKAGE_ROOT, 'pet');

  await mkdir(targetPetDir, { recursive: true });
  await syncBundledVoicesAsync(sourcePetDir, targetPetDir, force);

  const stampFile = join(targetPetDir, '.mihoyo-manifest.json');
  const selectionKey = selected.slice().sort().join(',');

  if (!force && existsSync(stampFile)) {
    try {
      const stamp = JSON.parse(await readFile(stampFile, 'utf8'));
      const allReady = selected.every((id) => isPetMediaComplete(targetPetDir, id));
      if (
        stamp.version === pkgVersion &&
        stamp.assetPacksVersion === ASSET_PACKS_VERSION &&
        stamp.selection === selectionKey &&
        allReady
      ) {
        return { skipped: true, version: pkgVersion, count: selected.length, targetPetDir, dshPetRoot };
      }
    } catch {
      // Re-sync if stamp unreadable
    }
  }

  const hasLocalAnimations = selected.every((id) =>
    existsSync(join(sourcePetDir, `${id}-animation`, '待机呼吸休闲.webm')),
  );

  if (hasLocalAnimations) {
    for (const id of selected) {
      if (signal?.aborted) throw new Error('Aborted');
      for (const sub of [`${id}-animation`, `${id}-memes`]) {
        const srcSub = join(sourcePetDir, sub);
        const dstSub = join(targetPetDir, sub);
        await rm(dstSub, { recursive: true, force: true });
        await cp(srcSub, dstSub, { recursive: true, force: true });
      }
      await copyFile(join(sourcePetDir, `${id}-avatar.png`), join(targetPetDir, `${id}-avatar.png`));
      await mergeMihoyoConfigAsync(
        join(sourcePetDir, `${id}-config.json`),
        join(targetPetDir, `${id}-config.json`),
      );
    }
  } else {
    const neededPacks = ASSET_PACKS.filter((pack) =>
      pack.pets.some(
        (id) =>
          selected.includes(id) &&
          (force ||
            !existsSync(join(targetPetDir, `${id}-animation`, '待机呼吸休闲.webm')) ||
            !existsSync(join(targetPetDir, `${id}-memes`, '元气问候.png'))),
      ),
    );

    for (const id of selected) {
      if (
        !force &&
        existsSync(join(targetPetDir, `${id}-animation`, '待机呼吸休闲.webm')) &&
        existsSync(join(targetPetDir, `${id}-memes`, '元气问候.png'))
      ) {
        await copyFile(join(sourcePetDir, `${id}-avatar.png`), join(targetPetDir, `${id}-avatar.png`));
        await mergeMihoyoConfigAsync(
          join(sourcePetDir, `${id}-config.json`),
          join(targetPetDir, `${id}-config.json`),
        );
      }
    }

    for (const pack of neededPacks) {
      if (signal?.aborted) break;
      const wantedInPack = pack.pets.filter((id) => selected.includes(id));
      logger?.info?.(`[dsh-pet-mihoyo] Downloading asset pack #${pack.id} (${wantedInPack.join(', ')})...`);
      const tgzBuf = await fetchPackBufferWithFallback(pack, signal, logger);
      await extractPetTgzToPetDir(tgzBuf, targetPetDir, {
        expectedSha512Hex: pack.sha512Hex,
        selectedIds: wantedInPack,
      });
      for (const id of wantedInPack) {
        await copyFile(join(sourcePetDir, `${id}-avatar.png`), join(targetPetDir, `${id}-avatar.png`));
        await mergeMihoyoConfigAsync(
          join(sourcePetDir, `${id}-config.json`),
          join(targetPetDir, `${id}-config.json`),
        );
      }
      if (typeof onBatchInstalled === 'function') {
        await onBatchInstalled(wantedInPack, dshPetRoot);
      }
    }
  }

  await writeFile(
    stampFile,
    JSON.stringify(
      {
        version: pkgVersion,
        assetPacksVersion: ASSET_PACKS_VERSION,
        selection: selectionKey,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  logger?.info?.(
    `[dsh-pet-mihoyo] Ready: ${selected.length} HoYoverse pet(s) (v${pkgVersion}) -> ${targetPetDir}`,
  );
  return { skipped: false, version: pkgVersion, count: selected.length, targetPetDir, dshPetRoot };
}

export function syncMihoyoToDshPet({ pets = 'all', dshHome = '', force = false, logger = console } = {}) {
  const pkgJson = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  const pkgVersion = String(pkgJson.version || '0.0.0');
  const selected = parseSelectedPets(pets);
  const homeDir = resolveDshHomeDir(dshHome);
  const dshPetRoot = join(homeDir, 'dsh-pet');
  const targetPetDir = join(dshPetRoot, 'pet');
  const sourcePetDir = join(PACKAGE_ROOT, 'pet');

  mkdirSync(targetPetDir, { recursive: true });
  syncBundledVoicesSync(sourcePetDir, targetPetDir, force);

  for (const id of selected) {
    mergeMihoyoConfigPreservingUserPrefs(
      join(sourcePetDir, `${id}-config.json`),
      join(targetPetDir, `${id}-config.json`),
    );
    cpSync(join(sourcePetDir, `${id}-avatar.png`), join(targetPetDir, `${id}-avatar.png`), { force: true });
    for (const sub of [`${id}-animation`, `${id}-memes`]) {
      const srcSub = join(sourcePetDir, sub);
      if (!existsSync(srcSub)) continue;
      const dstSub = join(targetPetDir, sub);
      if (existsSync(dstSub)) rmSync(dstSub, { recursive: true, force: true });
      cpSync(srcSub, dstSub, { recursive: true, force: true });
    }
  }

  writeFileSync(
    join(targetPetDir, '.mihoyo-manifest.json'),
    JSON.stringify(
      {
        version: pkgVersion,
        assetPacksVersion: ASSET_PACKS_VERSION,
        selection: selected.slice().sort().join(','),
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  logger?.info?.(`[dsh-pet-mihoyo] Installed/updated ${selected.length} HoYoverse pet(s) -> ${targetPetDir}`);
  return { skipped: false, version: pkgVersion, count: selected.length, targetPetDir, dshPetRoot };
}

export function discoverDshPetEndpoint(dshPetRoot) {
  const runtimeFile = join(dshPetRoot, 'standalone-runtime.json');
  if (existsSync(runtimeFile)) {
    try {
      const info = JSON.parse(readFileSync(runtimeFile, 'utf8'));
      if (info && info.port) {
        return { origin: `http://127.0.0.1:${info.port}`, token: String(info.token || '') };
      }
    } catch {
      // fall through
    }
  }

  const logFile = join(dshPetRoot, 'logs.txt');
  if (existsSync(logFile)) {
    try {
      const tail = readFileSync(logFile, 'utf8').slice(-32768);
      const matches = [...tail.matchAll(/http:\/\/127\.0\.0\.1:(\d+)/g)];
      if (matches.length > 0) {
        const port = matches[matches.length - 1][1];
        return { origin: `http://127.0.0.1:${port}`, token: '' };
      }
    } catch {
      // fall through
    }
  }
  return null;
}

export async function notifyDshPetHotReload(dshPetRoot) {
  const ep = discoverDshPetEndpoint(dshPetRoot);
  if (!ep) return false;
  try {
    const headers = { host: new URL(ep.origin).host };
    if (ep.token) headers['x-dsh-pet-token'] = ep.token;
    const res = await fetch(`${ep.origin}/dsh-pet-7340/reload`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
