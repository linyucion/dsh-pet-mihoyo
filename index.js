/**
 * `dsh-pet-mihoyo` — HoYoverse / Genshin Impact Desktop Pet Expansion Bundle for DeepSeek Harness (`dsh`).
 *
 * Unofficial free fan-made plugin (characters © miHoYo / HoYoverse).
 * v1.0.0 features:
 * 1. Dual-Form Klee (`klee` Classic Spark Knight + `klee-witch` Blossoming Starlight Witch Outfit):
 *    34 `640x360 @ 24fps` transparent `VP9 yuva420p` WebMs, 8 pose stickers, 2 avatars, 2 configs.
 * 2. Built-in 14-clip Klee Voice Engine (`pet/klee-voices/*.mp3`) with zero-window cross-platform playback,
 *    1-click voice mute toggle, and support for user drop-in `.mp3`/`.wav`/`.ogg` voice overrides!
 * 3. 7 interactive right-click「更多」stunts (voice jukebox, Jumpy Dumpty throw, Dual-Klee duet theater,
 *    Fish-Flavored Toast treat, window-top perching, confinement-room folder peek, and voice mute toggle).
 */

import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  MIHOYO_IDS,
  discoverDshPetEndpoint,
  ensureMihoyoInstalledAsync,
  notifyDshPetHotReload,
  resolveDshHomeDir,
} from './src/installer.mjs';
import {
  KLEE_RANDOM_VOICE_POOL,
  playKleeVoiceClip,
  toggleVoiceMuted,
} from './src/voice-player.mjs';

const execFileAsync = promisify(execFile);

export const name = 'dsh-pet-mihoyo';

const ROUTE_PREFIX = '/dsh-pet-7340';
const OWNER_ID = 'mihoyo-troupe-director';
const ONBOARD_MARKER = '.mihoyo-onboarded.json';

export const MENU_LABELS = [
  '🔊 听可莉说经典语音台词',
  '💥 扔出蹦蹦炸弹！(带语音)',
  '🍀 原皮×魔女双可莉贴贴剧场',
  '🍞 奖励热乎乎的鱼香吐司',
  '🪑 跳上当前窗口顶晃小皮靴',
  '🚪 躲进禁闭室小门探头',
  '🔕 切换可莉专属语音开关',
];

let voiceCursor = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callPetApi(ep, method, subPath, bodyObj = undefined, signal = undefined) {
  const headers = { host: new URL(ep.origin).host };
  if (ep.token) headers['x-dsh-pet-token'] = ep.token;
  let body;
  if (bodyObj !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(bodyObj);
  }
  const res = await fetch(`${ep.origin}${ROUTE_PREFIX}${subPath}`, {
    method,
    headers,
    body,
    signal,
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, status: res.status };
  }
}

async function queryTopWindowNormalized() {
  if (process.platform !== 'win32') return { x: 0.54, y: 0.24 };
  const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinRectHelper {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
}
"@
$h = [WinRectHelper]::GetForegroundWindow()
$r = New-Object WinRectHelper+RECT
[void][WinRectHelper]::GetWindowRect($h, [ref]$r)
$sw = [Math]::Max(1, [WinRectHelper]::GetSystemMetrics(0))
$sh = [Math]::Max(1, [WinRectHelper]::GetSystemMetrics(1))
$cx = (($r.L + $r.R) / 2.0) / $sw
$ty = ($r.T - 12.0) / $sh
Write-Output ("{0:F4},{1:F4}" -f $cx, $ty)
`;
  try {
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psScript], {
      timeout: 3000,
    });
    const [xs, ys] = stdout.trim().split(',');
    const x = Math.min(0.88, Math.max(0.12, parseFloat(xs) || 0.54));
    const y = Math.min(0.78, Math.max(0.08, parseFloat(ys) || 0.24));
    return { x, y };
  } catch {
    return { x: 0.54, y: 0.24 };
  }
}

async function getVisibleMihoyoPets(ep) {
  const state = await callPetApi(ep, 'GET', '/state');
  const petsObj = state?.sections?.pets?.pets || state?.pets || {};
  return MIHOYO_IDS.filter((id) => {
    const p = petsObj[id];
    return p && (!p.display || p.display !== 'none');
  });
}

export async function playKleeOnboardingWelcome(
  ep,
  dshPetRoot = '',
  { markOnboarded = false, initialDelayMs = 700, stepIntervalMs = 4600, enableVoice = true } = {},
) {
  const targetPetDir = dshPetRoot ? join(dshPetRoot, 'pet') : '';
  const markerPath = targetPetDir ? join(targetPetDir, ONBOARD_MARKER) : '';
  if (markOnboarded && markerPath && existsSync(markerPath)) {
    return { played: false, reason: 'already-onboarded' };
  }

  if (initialDelayMs > 0) await sleep(initialDelayMs);

  const visible = await getVisibleMihoyoPets(ep);
  if (visible.length === 0) return { played: false, reason: 'no-visible-pets' };

  const starter = visible.includes('klee') ? 'klee' : visible[0];

  if (enableVoice) playKleeVoiceClip('welcome-1', dshPetRoot);
  await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(starter)}`, { name: '点击回应-元气挥手' });
  await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(starter)}`, {
    text: '火花骑士，可莉，前来报到🍀！…呃，后面该说什么词来着？可莉背不下来啦！',
    image: '元气问候',
    duration: 4600,
    anim: false,
  });

  if (stepIntervalMs > 0) await sleep(stepIntervalMs);
  if (enableVoice) playKleeVoiceClip('welcome-2', dshPetRoot);
  await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(starter)}`, { name: '招牌特技-个人秀' });
  await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(starter)}`, {
    text: '哒哒哒✨ 右键「更多」能听可莉说话、扔蹦蹦炸弹，在设置里还能开启「琪花星烛·魔女可莉」一起玩哦！',
    image: '招牌得意',
    duration: 5800,
    anim: false,
  });

  if (markOnboarded && markerPath) {
    try {
      writeFileSync(
        markerPath,
        JSON.stringify({ onboardedAt: new Date().toISOString(), version: '1.0.0' }, null, 2) + '\n',
        'utf8',
      );
    } catch {
      // ignore marker write errors
    }
  }
  return { played: true, count: 2 };
}

export async function dispatchMihoyoMenuEvent(ep, ev, dshPetRoot = '', { enableVoice = true } = {}) {
  const { label, petId } = ev || {};
  if (!MIHOYO_IDS.includes(petId) || !label) return;

  if (label.includes('切换可莉专属语音开关')) {
    const nowMuted = toggleVoiceMuted(dshPetRoot);
    if (!nowMuted && enableVoice) {
      playKleeVoiceClip('adventure', dshPetRoot);
    }
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, {
      name: nowMuted ? '委屈叹气冒汗' : '点击回应-开心跃动',
    });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: nowMuted
        ? '嘘🤫 可莉专属语音已经静音啦，只保留可爱的文字气泡陪你安静工作哦~'
        : '好耶🔊！可莉专属语音重新开启啦，哒哒哒~🍀',
      image: nowMuted ? '委屈叹气' : '元气问候',
      duration: 4500,
      anim: false,
    });
    return;
  }

  if (label.includes('听可莉说经典语音台词')) {
    if (petId === 'klee-witch' && voiceCursor % 3 === 0) {
      voiceCursor += 1;
      if (enableVoice) playKleeVoiceClip('witch-bow', dshPetRoot);
      await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '东张西望' });
      await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
        text: '快看快看✨ 可莉换上琪花星烛的新裙子啦！蝴蝶结有没有戴正？像不像厉害的大魔女呀？',
        image: '可爱卖萌',
        duration: 5600,
        anim: false,
      });
      return;
    }
    const line = KLEE_RANDOM_VOICE_POOL[voiceCursor % KLEE_RANDOM_VOICE_POOL.length];
    voiceCursor += 1;
    if (enableVoice) playKleeVoiceClip(line.id, dshPetRoot);
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: line.anim });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: line.text,
      image: line.image,
      duration: 5200,
      anim: false,
    });
  } else if (label.includes('扔出蹦蹦炸弹')) {
    if (enableVoice) playKleeVoiceClip('jumpy-dumpty', dshPetRoot);
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '招牌特技-个人秀' });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: '蹦蹦炸弹🐰💥！全部嘟——卡恩！！火力全开🍀✨！',
      image: '招牌得意',
      duration: 4800,
      anim: false,
    });
  } else if (label.includes('双可莉贴贴剧场')) {
    const visible = await getVisibleMihoyoPets(ep);
    if (visible.includes('klee') && visible.includes('klee-witch')) {
      await Promise.all([
        callPetApi(ep, 'POST', '/position?pet=klee', { x: 0.48, y: 0.86, mode: 'spring' }),
        callPetApi(ep, 'POST', '/position?pet=klee-witch', { x: 0.58, y: 0.86, mode: 'spring' }),
      ]);
      await sleep(500);
      if (enableVoice) playKleeVoiceClip('duet-klee', dshPetRoot);
      await callPetApi(ep, 'POST', '/anim?pet=klee', { name: '点击回应-开心跃动' });
      await callPetApi(ep, 'POST', '/broadcast?pet=klee', {
        text: '哇✨ 是穿魔女新裙子的可莉耶！你的蹦蹦炸弹也会变出星星吗🍀？',
        image: '元气问候',
        duration: 4200,
        anim: false,
      });
      await sleep(4200);
      if (enableVoice) playKleeVoiceClip('duet-witch', dshPetRoot);
      await callPetApi(ep, 'POST', '/anim?pet=klee-witch', { name: '招牌特技-个人秀' });
      await callPetApi(ep, 'POST', '/broadcast?pet=klee-witch', {
        text: '嘿嘿🕯️ 会变成金闪闪的星烛火花哦！我们一起去大冒险吧，哒哒哒✨！',
        image: '招牌得意',
        duration: 4800,
        anim: false,
      });
    } else {
      if (enableVoice) playKleeVoiceClip('witch-bow', dshPetRoot);
      await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '点击回应-元气挥手' });
      await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
        text: '在 dsh-pet 设置面板把「可莉」和「魔女可莉」同时设为显示，就能看双可莉同台语音贴贴剧场啦🍀✨！',
        image: '可爱卖萌',
        duration: 5600,
        anim: false,
      });
    }
  } else if (label.includes('鱼香吐司')) {
    if (enableVoice) playKleeVoiceClip('fish-toast', dshPetRoot);
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '悠闲小憩摸鱼' });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: '热乎乎的鱼香吐司做好啦🍞🐟！吃饱了力气大，炸一整天鱼都不会饿肚子喽！',
      image: '可爱卖萌',
      duration: 5200,
      anim: false,
    });
  } else if (label.includes('窗口顶晃小皮靴')) {
    const pos = await queryTopWindowNormalized();
    if (enableVoice) playKleeVoiceClip('dadada', dshPetRoot);
    await callPetApi(ep, 'POST', `/position?pet=${encodeURIComponent(petId)}`, {
      x: pos.x,
      y: pos.y,
      mode: 'spring',
    });
    await sleep(600);
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '坐姿悠闲晃脚' });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: '哒哒哒~ 跳上窗口顶坐着吃吐司晃小皮靴，视野超好耶🪑🍀！',
      duration: 4800,
      anim: false,
    });
  } else if (label.includes('禁闭室小门探头')) {
    if (enableVoice) playKleeVoiceClip('solitary', dshPetRoot);
    await callPetApi(ep, 'POST', `/anim?pet=${encodeURIComponent(petId)}`, { name: '钻文件夹探头' });
    await callPetApi(ep, 'POST', `/broadcast?pet=${encodeURIComponent(petId)}`, {
      text: '城里放炮禁闭室报到🚪💦…琴团长应该还没发现可莉躲在这儿改新配方吧？',
      image: '委屈叹气',
      duration: 5200,
      anim: false,
    });
  }
}

export function apply(ctx, rawConfig = {}) {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const petsSelection = typeof cfg.pets === 'string' ? cfg.pets : 'all';
  const dshHomeOverride = typeof cfg.dshHome === 'string' ? cfg.dshHome : '';
  const enableDirector = cfg.enableDirector !== false;
  const logger = ctx?.logger ?? console;
  const dshPetRoot = join(resolveDshHomeDir(dshHomeOverride), 'dsh-pet');

  const registerEffect =
    typeof ctx?.effect === 'function'
      ? (fn) => ctx.effect(fn, 'dsh-pet-mihoyo: lifecycle')
      : (fn) => fn();

  registerEffect(() => {
    const abortCtrl = new AbortController();
    let disposed = false;

    const runBackground = async () => {
      let syncResult = { skipped: true, dshPetRoot, targetPetDir: join(dshPetRoot, 'pet') };
      try {
        syncResult = await ensureMihoyoInstalledAsync({
          pets: petsSelection,
          dshHome: dshHomeOverride,
          signal: abortCtrl.signal,
          logger,
          onBatchInstalled: async (_ids, root) => {
            if (!disposed) await notifyDshPetHotReload(root);
          },
        });
      } catch (err) {
        if (!disposed) {
          logger?.warn?.(`[dsh-pet-mihoyo] Sync failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }

      await sleep(1200);
      if (disposed) return;

      if (!syncResult.skipped) {
        await notifyDshPetHotReload(syncResult.dshPetRoot);
      }

      if (!enableDirector) return;

      let registered = false;
      let onboardChecked = false;
      while (!disposed) {
        const ep = discoverDshPetEndpoint(syncResult.dshPetRoot);
        if (!ep) {
          await sleep(4000);
          continue;
        }
        try {
          if (!registered) {
            const reg = await callPetApi(
              ep,
              'POST',
              '/menu/item',
              { owner: OWNER_ID, labels: MENU_LABELS, target: 'both' },
              abortCtrl.signal,
            );
            if (reg?.ok === true) registered = true;
            else {
              await sleep(4000);
              continue;
            }
          }

          if (!onboardChecked) {
            onboardChecked = true;
            await playKleeOnboardingWelcome(ep, syncResult.dshPetRoot, {
              markOnboarded: true,
              initialDelayMs: 900,
              stepIntervalMs: 4600,
            });
          }

          const poll = await callPetApi(
            ep,
            'GET',
            `/menu/events?owner=${encodeURIComponent(OWNER_ID)}&wait=8500`,
            undefined,
            abortCtrl.signal,
          );
          if (poll?.reason === 'unknown-owner') {
            registered = false;
            continue;
          }
          if (Array.isArray(poll?.events)) {
            for (const ev of poll.events) {
              await dispatchMihoyoMenuEvent(ep, ev, syncResult.dshPetRoot);
            }
          }
        } catch {
          if (disposed) break;
          await sleep(3000);
        }
      }
    };

    void runBackground();

    return () => {
      disposed = true;
      abortCtrl.abort();
      const ep = discoverDshPetEndpoint(dshPetRoot);
      if (ep) {
        void callPetApi(ep, 'DELETE', `/menu/item?owner=${encodeURIComponent(OWNER_ID)}`).catch(() => undefined);
      }
    };
  });
}

export default { name, apply };
