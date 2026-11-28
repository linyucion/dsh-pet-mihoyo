/**
 * Non-blocking, zero-window cross-platform voice clip player for `dsh-pet-mihoyo`.
 *
 * - Plays bundled `.mp3` clips from `$DSH_HOME/dsh-pet/pet/klee-voices/` (falling back to package `pet/klee-voices/`),
 *   so users can also drop in their own custom `.mp3` / `.wav` / `.ogg` voice overrides anytime!
 * - Stores user mute preference in `$DSH_HOME/dsh-pet/.mihoyo-voice-pref.json` (enabled by default).
 * - Uses `ffplay -nodisp -autoexit` when available (`<60ms` latency, zero window), falling back to
 *   Windows `System.Windows.Media.MediaPlayer` (`PresentationCore`), macOS `afplay`, or Linux `paplay`/`mpg123`.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_VOICES_DIR = resolve(HERE, '..', 'pet', 'klee-voices');

const PREF_FILE = '.mihoyo-voice-pref.json';
let activeChild = null;

export const KLEE_RANDOM_VOICE_POOL = [
  { id: 'welcome-1', anim: '点击回应-元气挥手', image: '元气问候', text: '火花骑士，可莉，前来报到！…呃，后面该说什么词来着？可莉背不下来啦🍀！' },
  { id: 'dadada', anim: '轻快小跑', image: '招牌得意', text: '哒哒哒，啦啦啦~ 今天天气真好，要和可莉一起去星落湖炸鱼吗🐟💥？' },
  { id: 'dodoco', anim: '东张西望', image: '可爱卖萌', text: '这是嘟嘟可，是可莉很久以前就交到的好朋友哦，要记住它的名字呀🧸✨！' },
  { id: 'dont-know', anim: '点击回应-元气挥手', image: '可爱卖萌', text: '唔……可莉不知道哦~ 如果是在爆炸现场发现的，绝对不是可莉干的🍀！' },
  { id: 'adventure', anim: '点击回应-开心跃动', image: '元气问候', text: '好耶！是大冒险！可莉要背着大书包第一个冲出去🎒✨！' },
];

export function readVoiceMuted(dshPetRoot) {
  if (!dshPetRoot) return false;
  const p = join(dshPetRoot, PREF_FILE);
  if (!existsSync(p)) return false;
  try {
    const data = JSON.parse(readFileSync(p, 'utf8'));
    return data?.muted === true;
  } catch {
    return false;
  }
}

export function toggleVoiceMuted(dshPetRoot) {
  const nextMuted = !readVoiceMuted(dshPetRoot);
  if (dshPetRoot) {
    try {
      mkdirSync(dshPetRoot, { recursive: true });
      writeFileSync(
        join(dshPetRoot, PREF_FILE),
        JSON.stringify({ muted: nextMuted, updatedAt: new Date().toISOString() }, null, 2) + '\n',
        'utf8',
      );
    } catch {
      // ignore write errors
    }
  }
  if (nextMuted && activeChild) {
    try {
      activeChild.kill();
    } catch {
      // ignore
    }
    activeChild = null;
  }
  return nextMuted;
}

export function resolveVoiceClipPath(clipId, dshPetRoot = '') {
  const roots = [];
  if (dshPetRoot) roots.push(join(dshPetRoot, 'pet', 'klee-voices'));
  roots.push(PKG_VOICES_DIR);

  for (const r of roots) {
    for (const ext of ['.mp3', '.wav', '.ogg']) {
      const candidate = join(r, `${clipId}${ext}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return '';
}

function stopCurrentAudio() {
  if (activeChild) {
    try {
      activeChild.kill();
    } catch {
      // ignore
    }
    activeChild = null;
  }
}

export function playKleeVoiceClip(clipId, dshPetRoot = '', { volume = 0.9 } = {}) {
  if (readVoiceMuted(dshPetRoot)) return false;
  const audioPath = resolveVoiceClipPath(clipId, dshPetRoot);
  if (!audioPath) return false;

  stopCurrentAudio();
  const volInt = Math.max(10, Math.min(100, Math.round(volume * 100)));

  const spawnDetached = (cmd, args, onFail) => {
    try {
      const child = spawn(cmd, args, {
        stdio: 'ignore',
        windowsHide: true,
      });
      activeChild = child;
      child.on('error', () => {
        if (activeChild === child) activeChild = null;
        if (onFail) onFail();
      });
      child.on('exit', () => {
        if (activeChild === child) activeChild = null;
      });
      return true;
    } catch {
      if (onFail) onFail();
      return false;
    }
  };

  if (process.platform === 'darwin') {
    return spawnDetached('afplay', ['-v', String(volume), audioPath]);
  }

  // Prefer ffplay (-nodisp -autoexit -loglevel quiet) on Windows & Linux for instant <60ms MP3/OGG playback
  return spawnDetached(
    'ffplay',
    ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(volInt), audioPath],
    () => {
      if (process.platform === 'win32') {
        const escaped = audioPath.replace(/'/g, "''");
        const ps = [
          'Add-Type -AssemblyName presentationCore;',
          '$p = New-Object System.Windows.Media.MediaPlayer;',
          `$p.Volume = ${(volInt / 100).toFixed(2)};`,
          `$p.Open([Uri]::new('${escaped}'));`,
          '$p.Play();',
          'Start-Sleep -Milliseconds 350;',
          'while ($p.NaturalDuration.HasTimeSpan -and $p.Position -lt $p.NaturalDuration.TimeSpan) { Start-Sleep -Milliseconds 150 }',
          'Start-Sleep -Milliseconds 200;',
          '$p.Close();',
        ].join(' ');
        spawnDetached('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps]);
      } else {
        spawnDetached('paplay', [audioPath], () => spawnDetached('mpg123', ['-q', audioPath]));
      }
    },
  );
}
