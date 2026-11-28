#!/usr/bin/env node
import { ensureMihoyoInstalledAsync, notifyDshPetHotReload } from '../src/installer.mjs';

const args = process.argv.slice(2);
const force = args.includes('--force');
let pets = 'all';
let dshHome = '';

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--pets' && args[i + 1]) pets = args[++i];
  else if (args[i] === '--dsh-home' && args[i + 1]) dshHome = args[++i];
}

ensureMihoyoInstalledAsync({ pets, dshHome, force })
  .then(async (res) => {
    await notifyDshPetHotReload(res.dshPetRoot);
    console.log(`✅ dsh-pet-mihoyo ready (${res.count} pet(s) -> ${res.targetPetDir})`);
  })
  .catch((err) => {
    console.error('❌ Installation failed:', err);
    process.exit(1);
  });
