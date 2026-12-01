import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const ROKU_DIR = path.join(ROOT, 'roku-channel');
const IMAGES_DIR = path.join(ROKU_DIR, 'images');
const OUTPUT_ZIP = path.join(ROOT, 'roku-pull-board.zip');

// --- CRC32 Table (shared by PNG encoder & ZIP writer) ---
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// --- Minimal Spec-Compliant RGB PNG Generator ---
function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgbBuffer.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawBrandedImage(width, height, isSplash = false) {
  const buf = Buffer.alloc(width * height * 3);

  const setPx = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = (y * width + x) * 3;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
  };

  const fillRect = (x0, y0, w, h, r, g, b) => {
    const xEnd = Math.min(width, Math.round(x0 + w));
    const yEnd = Math.min(height, Math.round(y0 + h));
    for (let y = Math.max(0, Math.round(y0)); y < yEnd; y++) {
      for (let x = Math.max(0, Math.round(x0)); x < xEnd; x++) {
        setPx(x, y, r, g, b);
      }
    }
  };

  // Dark slate background (#020617 -> subtle top navy glow)
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const r = Math.round(11 * (1 - t) + 2 * t);
    const g = Math.round(19 * (1 - t) + 6 * t);
    const b = Math.round(37 * (1 - t) + 23 * t);
    for (let x = 0; x < width; x++) {
      setPx(x, y, r, g, b);
    }
  }

  // 6 Department Accent Colors
  const deptColors = [
    [56, 189, 248],  // Audio - Sky Blue
    [245, 158, 11],  // Lighting - Amber
    [168, 85, 247],  // Video - Purple
    [249, 115, 22],  // Staging/Rigging - Orange
    [16, 185, 129],  // Power/Cable - Emerald
    [244, 63, 94],   // Trucking - Rose
  ];

  // Top color ribbon split into 6 department segments
  const ribbonH = Math.max(6, Math.round(height * 0.035));
  const segW = width / deptColors.length;
  deptColors.forEach(([r, g, b], i) => {
    fillRect(i * segW, 0, segW + 1, ribbonH, r, g, b);
  });

  // Draw stylized 3x2 pull-card board graphic in the center
  const boardW = Math.round(width * (isSplash ? 0.54 : 0.78));
  const boardH = Math.round(height * (isSplash ? 0.46 : 0.66));
  const startX = Math.round((width - boardW) / 2);
  const startY = Math.round((height - boardH) / 2 + ribbonH * 0.4);
  const gap = Math.max(6, Math.round(boardW * 0.035));
  const cardW = Math.floor((boardW - gap * 2) / 3);
  const cardH = Math.floor((boardH - gap) / 2);

  for (let idx = 0; idx < 6; idx++) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = startX + col * (cardW + gap);
    const cy = startY + row * (cardH + gap);
    const [r, g, b] = deptColors[idx];

    // Card border & body
    fillRect(cx, cy, cardW, cardH, 30, 41, 59);
    fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4, 15, 23, 42);
    // Card top department accent
    const stripH = Math.max(4, Math.round(cardH * 0.11));
    fillRect(cx + 2, cy + 2, cardW - 4, stripH, r, g, b);

    // Stylized checklist bars inside each card
    const padX = Math.max(6, Math.round(cardW * 0.1));
    const lineH = Math.max(3, Math.round(cardH * 0.08));
    const line1Y = cy + stripH + Math.round(cardH * 0.16);
    const line2Y = line1Y + Math.round(cardH * 0.22);
    const line3Y = line2Y + Math.round(cardH * 0.22);

    fillRect(cx + padX, line1Y, Math.round(cardW * 0.68), lineH, 226, 232, 240);
    fillRect(cx + padX, line2Y, Math.round(cardW * 0.52), lineH, 148, 163, 184);
    fillRect(cx + padX, line3Y, Math.round(cardW * 0.78), Math.max(3, Math.round(lineH * 0.85)), r, g, b);
  }

  return encodePng(width, height, buf);
}

// --- Detect Best Local LAN IP (prefers 192.168 / 10 / 172 private Wi-Fi/LAN) ---
function detectBestLanIp() {
  const nets = os.networkInterfaces();
  const addrs = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        addrs.push(net.address);
      }
    }
  }
  const score = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    return 3;
  };
  addrs.sort((a, b) => score(a) - score(b));
  return addrs[0] || '192.168.1.100';
}

// --- Pure-Node Forward-Slash ZIP Writer (Roku Linux Installer Compatible) ---
function collectFiles(dir, prefix = '') {
  const entries = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, item.name);
    const rel = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      entries.push(...collectFiles(abs, rel));
    } else if (item.isFile()) {
      entries.push({ abs, rel });
    }
  }
  return entries;
}

function writeZipArchive(files, outPath) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const rawData = fs.readFileSync(file.abs);
    const compressed = zlib.deflateRawSync(rawData, { level: 6 });
    const crc = crc32(rawData);
    const nameBuf = Buffer.from(file.rel, 'utf8'); // guaranteed forward slashes

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8); // flags
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outPath, Buffer.concat([...localParts, centralDir, eocd]));
}

// --- Run Build ---
const argIdx = process.argv.indexOf('--server');
const customServer = argIdx !== -1 ? process.argv[argIdx + 1] : null;
const defaultServerUrl = customServer || `http://${detectBestLanIp()}:3000`;

// 1. Update default server URL in config.brs
const configBrs = `' Auto-generated by "npm run roku:build"
' Press * (Options) on the Roku remote anytime to edit this URL on the TV.

function GetDefaultServerUrl() as String
    return "${defaultServerUrl}"
end function
`;
fs.writeFileSync(path.join(ROKU_DIR, 'source', 'config.brs'), configBrs, 'utf8');

// 2. Generate valid Roku channel poster & splash PNGs
fs.mkdirSync(IMAGES_DIR, { recursive: true });
fs.writeFileSync(path.join(IMAGES_DIR, 'channel-poster_hd.png'), drawBrandedImage(290, 218, false));
fs.writeFileSync(path.join(IMAGES_DIR, 'channel-poster_sd.png'), drawBrandedImage(214, 144, false));
fs.writeFileSync(path.join(IMAGES_DIR, 'splash_fhd.png'), drawBrandedImage(1920, 1080, true));
fs.writeFileSync(path.join(IMAGES_DIR, 'splash_hd.png'), drawBrandedImage(1280, 720, true));
// Also write a 540x405 poster for the Roku Developer Portal Beta Channel upload form
fs.writeFileSync(path.join(ROOT, 'roku-store-poster-540x405.png'), drawBrandedImage(540, 405, false));

// 3. Zip roku-channel/ with manifest at root and POSIX forward slashes
const files = collectFiles(ROKU_DIR);
writeZipArchive(files, OUTPUT_ZIP);

const stat = fs.statSync(OUTPUT_ZIP);
console.log(`\n==================================================`);
console.log(`  ROKU CHANNEL PACKAGE BUILT SUCCESSFULLY`);
console.log(`==================================================`);
console.log(`  Package:      ${OUTPUT_ZIP} (${(stat.size / 1024).toFixed(1)} KB)`);
console.log(`  Default URL:  ${defaultServerUrl}`);
console.log(`  Files zipped: ${files.length}`);
for (const f of files) {
  console.log(`    - ${f.rel}`);
}
console.log(`\n  How to install on a Roku TV:`);
console.log(`    1. On the Roku remote press: Home x3, Up x2, Right, Left, Right, Left, Right`);
console.log(`    2. Enable Installer, set a dev password, note the Roku TV's IP`);
console.log(`    3. Open http://<ROKU_TV_IP> in your PC browser (user: rokudev)`);
console.log(`    4. Upload roku-pull-board.zip and click Install!`);
console.log(`    5. Press OK on the Roku remote to pick that TV's department.`);
console.log(`==================================================\n`);
