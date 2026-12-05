#!/usr/bin/env node
/**
 * Generate the new app icon ("Aperture" design — same "lens" meaning as Lens's
 * shutter, but dark-glass + neon-teal style instead of flat blue shards).
 *
 * Outputs (into /Users/jackyz/Desktop/gitrepo/lens/open-lens/build):
 *   icon.svg            — design source
 *   icon.png            — 512x512 (electron-builder linux / window icon)
 *   icons/512x512.png, icons/512x512@2x.png
 *   icon.icns           — macOS (from iconset via iconutil)
 *   icon.ico            — Windows (PNG-embedded entries 256/48/32/16)
 *   preview-512.png     — same as icon.png (for review)
 */
const fs = require("fs");
const nodePath = require("path");
const path = require("path");
const sharp = require(nodePath.resolve(__dirname, "../../packages/generate-tray-icons/node_modules/sharp"));
const { execSync } = require("child_process");

const OUT = __dirname;

// ---------- geometry ----------
const C = 512; // center
const ROT0 = -8; // slight overall rotation for dynamism (degrees)

const rot = (x, y, deg) => {
  const a = (deg * Math.PI) / 180;
  const dx = x - C, dy = y - C;
  return [C + dx * Math.cos(a) - dy * Math.sin(a), C + dx * Math.cos(a) + 0 * 0 + dx * 0 + dy * Math.cos(a) + dx * Math.sin(a) * 1 * 0 + (dx * Math.sin(a) + dy * Math.cos(a))];
};
// simpler correct 2D rotation
const rot2 = (x, y, deg) => {
  const a = (deg * Math.PI) / 180;
  const dx = x - C, dy = y - C;
  return [
    +(C + dx * Math.cos(a) - dy * Math.sin(a)).toFixed(1),
    +(C + dx * Math.sin(a) + dy * Math.cos(a)).toFixed(1),
  ];
};

// blade base points (screen coords, y down)
// P1: inner tip on inner circle (r=150) at angle 0 (right side)
// P2: on outer circle (r=300) at math-angle 100deg
// P3: on outer circle (r=300) at math-angle 44deg
const pt = (r, degMath) => [C + r * Math.cos((degMath * Math.PI) / 180), C - r * Math.sin((degMath * Math.PI) / 180)];
const P1 = pt(150, 0);   // (662, 512)
const P2 = pt(300, 100); // (460, 217)
const P3 = pt(300, 44);  // (728, 304)

// ---------- svg ----------
const bladePaths = [];
for (let k = 0; k < 6; k++) {
  const a = k * 60 + ROT0;
  const [x1, y1] = rot2(...P1, a);
  const [x2, y2] = rot2(...P2, a);
  const [x3, y3] = rot2(...P3, a);
  bladePaths.push(
    `<path d="M ${x1} ${y1} L ${x2} ${y2} A 300 300 0 0 1 ${x3} ${y3} Z" fill="url(#blade)" stroke="#0A0F1C" stroke-width="13" stroke-linejoin="round"/>`
  );
}

const glint = (() => {
  const [gx1, gy1] = pt(326, 152);
  const [gx2, gy2] = pt(326, 108);
  return `<path d="M ${gx1.toFixed(1)} ${gy1.toFixed(1)} A 326 326 0 0 1 ${gx2.toFixed(1)} ${gy2.toFixed(1)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="15" stroke-linecap="round"/>`;
})();

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#182342"/>
      <stop offset="0.55" stop-color="#0E1526"/>
      <stop offset="1" stop-color="#0A0F1C"/>
    </linearGradient>
    <radialGradient id="bgSheen" cx="0.5" cy="0.06" r="0.9">
      <stop offset="0" stop-color="#3B5A8C" stop-opacity="0.55"/>
      <stop offset="0.55" stop-color="#3B5A8C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#0E7490" stop-opacity="0.5"/>
      <stop offset="0.6" stop-color="#0E7490" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#0E7490" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hotGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#A5F3FC" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#A5F3FC" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="blade" gradientUnits="userSpaceOnUse" x1="220" y1="160" x2="820" y2="880">
      <stop offset="0" stop-color="#5EEAD4"/>
      <stop offset="0.5" stop-color="#22D3EE"/>
      <stop offset="1" stop-color="#0EA5E9"/>
    </linearGradient>
    <linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="240" y1="180" x2="800" y2="860">
      <stop offset="0" stop-color="#9DB2D9"/>
      <stop offset="0.5" stop-color="#5C6E93"/>
      <stop offset="1" stop-color="#3A4664"/>
    </linearGradient>
  </defs>

  <!-- background: dark glass rounded square -->
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bgSheen)"/>
  <rect x="101.5" y="101.5" width="821" height="821" rx="183.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="3"/>

  <!-- lens barrel ring -->
  <circle cx="512" cy="512" r="326" fill="none" stroke="url(#ring)" stroke-width="20"/>
  <circle cx="512" cy="512" r="312" fill="none" stroke="#0A0F1C" stroke-opacity="0.6" stroke-width="6"/>

  <!-- iris -->
  <circle cx="512" cy="512" r="300" fill="#0B1322"/>
  <circle cx="512" cy="512" r="300" fill="url(#glow)"/>
  ${bladePaths.join("\n  ")}
  <circle cx="512" cy="512" r="118" fill="url(#hotGlow)"/>

  <!-- glass glint on ring -->
  ${glint}
</svg>
`;

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, "icons"), { recursive: true });
const svgPath = path.join(OUT, "icon.svg");
fs.writeFileSync(svgPath, svg);

// ---------- render ----------
const pngFromSvg = async (size) =>
  sharp(svgPath, { density: 72 * (size / 1024) > 72 ? undefined : undefined })
    .resize(size, size)
    .png()
    .toBuffer();

(async () => {
  const png1024 = await sharp(svgPath, { density: 96 }).resize(1024, 1024).png().toBuffer();
  const png512 = await sharp(png1024).resize(512, 512).png().toBuffer();
  const png256 = await sharp(png1024).resize(256, 256).png().toBuffer();
  const png128 = await sharp(png1024).resize(128, 128).png().toBuffer();
  const png64 = await sharp(png1024).resize(64, 64).png().toBuffer();
  const png48 = await sharp(png1024).resize(48, 48).png().toBuffer();
  const png32 = await sharp(png1024).resize(32, 32).png().toBuffer();
  const png16 = await sharp(png1024).resize(16, 16).png().toBuffer();

  fs.writeFileSync(path.join(OUT, "icon.png"), png512);
  fs.writeFileSync(path.join(OUT, "preview-512.png"), png512);
  fs.writeFileSync(path.join(OUT, "icons", "512x512.png"), png512);
  fs.writeFileSync(path.join(OUT, "icons", "512x512@2x.png"), png1024);

  // iconset -> icns
  const iconset = "/tmp/opencode/appicon.iconset";
  fs.rmSync(iconset, { recursive: true, force: true });
  fs.mkdirSync(iconset, { recursive: true });
  const write = (name, buf) => fs.writeFileSync(path.join(iconset, name), buf);
  write("icon_16x16.png", png16);
  write("icon_16x16@2x.png", png32);
  write("icon_32x32.png", png32);
  write("icon_32x32@2x.png", png64);
  write("icon_128x128.png", png128);
  write("icon_128x128@2x.png", png256);
  write("icon_256x256.png", png256);
  write("icon_256x256@2x.png", png512);
  write("icon_512x512.png", png512);
  write("icon_512x512@2x.png", png1024);
  execSync(`iconutil -c icns "${iconset}" -o "${path.join(OUT, "icon.icns")}"`);

  // ico (PNG-embedded entries: 256/48/32/16)
  const entries = [
    [256, png256],
    [48, png48],
    [32, png32],
    [16, png16],
  ];
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dirSize = 16 * entries.length;
  let offset = 6 + dirSize;
  const dirEntries = [];
  const blobs = [];
  for (const [size, buf] of entries) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size === 256 ? 0 : size, 0);
    e.writeUInt8(size === 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); // colors
    e.writeUInt8(0, 3); // reserved
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bpp
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += buf.length;
    dirEntries.push(e);
    blobs.push(buf);
  }
  const ico = Buffer.concat([header, ...dirEntries, ...blobs]);
  fs.writeFileSync(path.join(OUT, "icon.ico"), ico);

  console.log("written:", fs.readdirSync(OUT).join(", "));
})();
