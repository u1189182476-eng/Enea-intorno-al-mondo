// build-icons.js: genera icon-192.png e icon-512.png reali (PNG binari conformi a standard W3C)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Tabella CRC32 standard IEEE 802.3
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0 ^ (-1);
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
  }
  return (crc ^ (-1)) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;  // 8 bit per canale
  ihdrData[9] = 6;  // RGBA
  ihdrData[10] = 0; // deflate
  ihdrData[11] = 0; // standard filter
  ihdrData[12] = 0; // no interlace
  const ihdr = makeChunk('IHDR', ihdrData);

  // Scanlines con filtro 0 (None)
  const scanlines = Buffer.alloc(height * (1 + width * 4));
  let srcOffset = 0;
  let dstOffset = 0;
  for (let y = 0; y < height; y++) {
    scanlines[dstOffset++] = 0; // byte filtro
    rgbaBuffer.copy(scanlines, dstOffset, srcOffset, srcOffset + width * 4);
    dstOffset += width * 4;
    srcOffset += width * 4;
  }

  const compressed = zlib.deflateSync(scanlines, { level: 9 });
  const idat = makeChunk('IDAT', compressed);
  const iend = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdr, idat, iend]);
}

// Disegno rasterizzato dell'icona di Enea in RGBA
function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);

  // Colori Enea
  const C_BG1 = [255, 200, 31, 255];    // #ffc81f oro base
  const C_BG2 = [255, 219, 99, 255];    // #ffdb63 oro raggi
  const C_SKIN = [248, 202, 160, 255];  // #f8caa0 pelle
  const C_HAIR = [67, 38, 26, 255];     // #43261a capelli castani scuri
  const C_RED = [227, 38, 44, 255];     // #e3262c rosso maglia/cappello
  const C_RED_D = [192, 26, 34, 255];   // #c01a22 rosso scuro visiera
  const C_WHITE = [255, 255, 255, 255]; // #ffffff
  const C_INK = [43, 26, 46, 255];      // #2b1a2e contorno cartoon
  const C_MOUTH = [140, 34, 48, 255];   // #8c2230 bocca
  const C_TONGUE = [240, 120, 122, 255];// lingua
  const C_BLUSH = [240, 110, 100, 120]; // guance
  const C_EYE_B = [107, 61, 28, 255];   // iride castano
  const C_PUPIL = [28, 15, 10, 255];    // pupilla nera
  const C_YELLOW = [255, 200, 31, 255]; // bordo 'E'
  const C_BLUE = [23, 58, 140, 255];    // #173a8c blu Eneide

  const cx = size / 2;
  const cy = size / 2;

  function setPx(x, y, c) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    const a = c[3] / 255;
    if (a >= 0.99) {
      buf[idx] = c[0];
      buf[idx + 1] = c[1];
      buf[idx + 2] = c[2];
      buf[idx + 3] = 255;
    } else {
      const inv = 1 - a;
      buf[idx] = Math.round(c[0] * a + buf[idx] * inv);
      buf[idx + 1] = Math.round(c[1] * a + buf[idx + 1] * inv);
      buf[idx + 2] = Math.round(c[2] * a + buf[idx + 2] * inv);
      buf[idx + 3] = 255;
    }
  }

  // 1. Sfondo a raggi solari (12 settori rotanti)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const angle = Math.atan2(y - cy, x - cx);
      const sector = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 12);
      const col = (sector % 2 === 0) ? C_BG2 : C_BG1;
      setPx(x, y, col);
    }
  }

  // Funzioni helper per forme geometriche
  function fillCircle(ox, oy, r, col) {
    const x0 = Math.max(0, Math.floor(ox - r - 1));
    const x1 = Math.min(size - 1, Math.ceil(ox + r + 1));
    const y0 = Math.max(0, Math.floor(oy - r - 1));
    const y1 = Math.min(size - 1, Math.ceil(oy + r + 1));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = (x - ox) * (x - ox) + (y - oy) * (y - oy);
        if (d2 <= r2) setPx(x, y, col);
      }
    }
  }

  function fillEllipse(ox, oy, rx, ry, col) {
    const x0 = Math.max(0, Math.floor(ox - rx - 1));
    const x1 = Math.min(size - 1, Math.ceil(ox + rx + 1));
    const y0 = Math.max(0, Math.floor(oy - ry - 1));
    const y1 = Math.min(size - 1, Math.ceil(oy + ry + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - ox) / rx;
        const ny = (y - oy) / ry;
        if (nx * nx + ny * ny <= 1) setPx(x, y, col);
      }
    }
  }

  function fillBox(x0, y0, w, h, col) {
    const xStart = Math.max(0, Math.floor(x0));
    const xEnd = Math.min(size - 1, Math.ceil(x0 + w));
    const yStart = Math.max(0, Math.floor(y0));
    const yEnd = Math.min(size - 1, Math.ceil(y0 + h));
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        setPx(x, y, col);
      }
    }
  }

  const s = size / 512; // fattore di scala rispetto al template 512x512

  // 2. Maglietta rossa di Enea (petto e spalle)
  // Bordo scuro maglietta
  fillEllipse(256 * s, 480 * s, 185 * s, 115 * s, C_INK);
  // Interno maglietta rossa
  fillEllipse(256 * s, 480 * s, 180 * s, 110 * s, C_RED);
  fillBox(110 * s, 440 * s, 292 * s, 72 * s, C_RED);

  // Lettera "E" bianca con bordo giallo sul petto
  const eX = 256 * s;
  const eY = 445 * s;
  const eW = 34 * s;
  const eH = 46 * s;
  const eThick = 12 * s;

  // Bordo giallo 'E'
  fillBox(eX - eW - 3 * s, eY - eH - 3 * s, eW * 2 + 6 * s, eH * 2 + 6 * s, C_YELLOW);
  fillBox(eX - eW + eThick + 2 * s, eY - eH + eThick - 1 * s, eW * 2, eH - eThick * 0.5, C_RED);
  fillBox(eX - eW + eThick + 2 * s, eY + 2 * s, eW * 2, eH - eThick * 0.5, C_RED);

  // Bianco 'E'
  fillBox(eX - eW, eY - eH, eW * 2, eH * 2, C_WHITE);
  fillBox(eX - eW + eThick, eY - eH + eThick, eW * 2, eH - eThick * 1.3, C_RED);
  fillBox(eX - eW + eThick, eY + 2 * s, eW * 2, eH - eThick * 1.3, C_RED);

  // 3. Collo
  fillBox(228 * s, 310 * s, 56 * s, 45 * s, C_INK);
  fillBox(231 * s, 312 * s, 50 * s, 42 * s, C_SKIN);

  // 4. Capelli castani scuri (retro)
  fillCircle(256 * s, 240 * s, 122 * s, C_INK);
  fillCircle(256 * s, 240 * s, 118 * s, C_HAIR);

  // Orecchie
  fillCircle(148 * s, 255 * s, 24 * s, C_INK);
  fillCircle(148 * s, 255 * s, 21 * s, C_SKIN);
  fillCircle(364 * s, 255 * s, 24 * s, C_INK);
  fillCircle(364 * s, 255 * s, 21 * s, C_SKIN);

  // 5. Viso
  fillEllipse(256 * s, 245 * s, 108 * s, 98 * s, C_INK);
  fillEllipse(256 * s, 245 * s, 104 * s, 94 * s, C_SKIN);

  // Ciuffo capelli castani
  fillCircle(172 * s, 192 * s, 30 * s, C_HAIR);
  fillCircle(202 * s, 182 * s, 28 * s, C_HAIR);
  fillCircle(338 * s, 192 * s, 28 * s, C_HAIR);

  // Guance rosate
  fillCircle(195 * s, 280 * s, 18 * s, C_BLUSH);
  fillCircle(317 * s, 280 * s, 18 * s, C_BLUSH);

  // Occhi grandi cartoon
  // Occhio sinistro
  fillEllipse(215 * s, 235 * s, 22 * s, 30 * s, C_INK);
  fillEllipse(215 * s, 235 * s, 20 * s, 28 * s, C_WHITE);
  fillEllipse(222 * s, 238 * s, 13 * s, 18 * s, C_EYE_B);
  fillEllipse(224 * s, 239 * s, 8 * s, 12 * s, C_PUPIL);
  fillCircle(218 * s, 228 * s, 5 * s, C_WHITE);

  // Occhio destro
  fillEllipse(297 * s, 235 * s, 22 * s, 30 * s, C_INK);
  fillEllipse(297 * s, 235 * s, 20 * s, 28 * s, C_WHITE);
  fillEllipse(304 * s, 238 * s, 13 * s, 18 * s, C_EYE_B);
  fillEllipse(306 * s, 239 * s, 8 * s, 12 * s, C_PUPIL);
  fillCircle(300 * s, 228 * s, 5 * s, C_WHITE);

  // Naso
  fillCircle(256 * s, 260 * s, 7 * s, [210, 140, 95, 255]);

  // Sorriso allegro
  fillEllipse(256 * s, 288 * s, 26 * s, 16 * s, C_INK);
  fillEllipse(256 * s, 287 * s, 24 * s, 14 * s, C_MOUTH);
  fillEllipse(256 * s, 293 * s, 16 * s, 8 * s, C_TONGUE);

  // 6. Cappello da baseball rosso
  // Calotta
  fillEllipse(256 * s, 142 * s, 114 * s, 78 * s, C_INK);
  fillEllipse(256 * s, 142 * s, 110 * s, 74 * s, C_RED);

  // Visiera curva rossa scura
  fillEllipse(256 * s, 185 * s, 132 * s, 36 * s, C_INK);
  fillEllipse(256 * s, 184 * s, 128 * s, 32 * s, C_RED_D);

  // Bottone in cima al cappello
  fillCircle(256 * s, 70 * s, 12 * s, C_INK);
  fillCircle(256 * s, 70 * s, 9 * s, C_RED_D);

  // Bordo circolare esterno sottile blu per finitura
  const rOuter = size * 0.492;
  const rOuter2 = rOuter * rOuter;
  const rInner = size * 0.472;
  const rInner2 = rInner * rInner;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 >= rInner2 && d2 <= rOuter2) {
        setPx(x, y, C_BLUE);
      }
    }
  }

  return buf;
}

function generatePng(size) {
  const rgba = renderIcon(size);
  return encodePng(size, size, rgba);
}

// Se eseguito direttamente tramite CLI: `node build-icons.js`
if (require.main === module) {
  const root = __dirname;
  console.log('Generazione icone PNG per La Nuova Eneide...');

  const p192 = path.join(root, 'icon-192.png');
  const b192 = generatePng(192);
  fs.writeFileSync(p192, b192);
  console.log('Creato icon-192.png (' + b192.length + ' byte)');

  const p512 = path.join(root, 'icon-512.png');
  const b512 = generatePng(512);
  fs.writeFileSync(p512, b512);
  console.log('Creato icon-512.png (' + b512.length + ' byte)');

  console.log('Icone PNG pronte per Vercel/GitHub!');
}

module.exports = { generatePng, renderIcon, encodePng };
