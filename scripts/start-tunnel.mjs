import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.PORT || '3000';
const LOCAL_URL = `http://127.0.0.1:${PORT}`;

function findCloudflared() {
  const candidates = [
    'cloudflared',
    'cloudflared.exe',
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
  ];
  for (const c of candidates) {
    if (c.includes('\\') && fs.existsSync(c)) return c;
  }
  return 'cloudflared';
}

const bin = findCloudflared();
console.log(`\nStarting Cloudflare Quick Tunnel -> ${LOCAL_URL} ...`);
console.log(`(Make sure "npm start" is also running so port ${PORT} is live.)\n`);

const child = spawn(bin, ['tunnel', '--url', LOCAL_URL, '--no-autoupdate'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let foundUrl = false;
const urlRegex = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

function handleOutput(chunk) {
  const text = chunk.toString();
  const match = text.match(urlRegex);
  if (match && !foundUrl) {
    foundUrl = true;
    const publicUrl = match[0];

    // Automatically rebuild roku-pull-board.zip with the live HTTPS tunnel URL
    try {
      execFileSync(process.execPath, ['scripts/build-roku.mjs', '--server', publicUrl], {
        stdio: 'ignore',
      });
    } catch (err) {
      console.error('Warning: failed to rebuild roku-pull-board.zip:', err.message);
    }

    console.log(`\n==========================================================`);
    console.log(`  CLOUDFLARE TUNNEL IS LIVE (Works on Isolated Wi-Fi!)`);
    console.log(`==========================================================`);
    console.log(`  Public HTTPS URL:  ${publicUrl}`);
    console.log(`  Floor Manager:     ${publicUrl}/manage`);
    console.log(`  Roku Server URL:   ${publicUrl}`);
    console.log(`  Roku Zip Updated:  roku-pull-board.zip (baked with URL)`);
    console.log(`==========================================================`);
    console.log(`  Keep this window open while your TVs are using the board.\n`);
  }
}

child.stdout.on('data', handleOutput);
child.stderr.on('data', handleOutput);

child.on('error', (err) => {
  console.error(`\nCould not launch cloudflared (${err.message}).`);
  console.error(`Install it with: winget install --id Cloudflare.cloudflared\n`);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
