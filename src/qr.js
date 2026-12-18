// QR code encoder (pure JS, ECC level L, byte mode, versions 1-6).
// Ported faithfully from sub-merge/sub_merge.py (qr_modules / qr_svg),
// our own code. No external library: the merged link is ~60 chars, which
// fits in version 4-L, and version 6-L holds up to ~130 chars. Longer
// text returns '' and the page simply shows the link without a QR code.

const QR_TOTAL = [null, 26, 44, 70, 100, 134, 172];
const QR_ECC_LEN = [null, 7, 10, 15, 20, 26, 18];
const QR_BLOCKS = [null, 1, 1, 1, 1, 1, 2];
const QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];

function gfTables() {
  const exp = new Array(512).fill(0);
  const log = new Array(256).fill(0);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = x;
    log[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
  return [exp, log];
}

const [QR_EXP, QR_LOG] = gfTables();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return QR_EXP[QR_LOG[a] + QR_LOG[b]];
}

function rsDivisor(degree) {
  // Generator polynomial prod_{i=0}^{degree-1} (x + alpha^i), alpha = 2,
  // coefficients in descending order; first coefficient is 1.
  let poly = [1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
    root = gfMul(root, 2);
  }
  return poly;
}

function rsRemainder(data, divisor) {
  // Polynomial long division: data + degree zero bytes, divided by the
  // generator polynomial; returns the last `degree` bytes.
  const degree = divisor.length - 1;
  const rem = data.concat(new Array(degree).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = rem[i];
    if (coef) {
      for (let j = 0; j < divisor.length; j++) {
        rem[i + j] ^= gfMul(divisor[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

function formatBits(mask) {
  // ECC level L = 01, plus 3 mask bits; BCH with generator 0x537,
  // masked with 0x5412. Returns 15 bits, MSB first.
  const data = (0b01 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function masked(r, c, mask) {
  if (mask === 0) return (r + c) % 2 === 0;
  if (mask === 1) return r % 2 === 0;
  if (mask === 2) return c % 3 === 0;
  if (mask === 3) return (r + c) % 3 === 0;
  if (mask === 4) return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
  if (mask === 5) return ((r * c) % 2) + ((r * c) % 3) === 0;
  if (mask === 6) return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
  return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
}

function penalty(matrix) {
  const size = matrix.length;
  let score = 0;
  // N1: runs of 5+ same colour in rows/columns.
  for (const isRow of [true, false]) {
    for (let i = 0; i < size; i++) {
      let run = 1;
      let prev = isRow ? matrix[i][0] : matrix[0][i];
      for (let j = 1; j < size; j++) {
        const cur = isRow ? matrix[i][j] : matrix[j][i];
        if (cur === prev) {
          run += 1;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
          prev = cur;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
  }
  // N2: 2x2 blocks of one colour.
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = matrix[r][c];
      if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  // N3: finder-like patterns 10111010000 / 00001011101.
  const pat1 = [true, false, true, true, true, false, true, false, false, false, false];
  const pat2 = [false, false, false, false, true, false, true, true, true, false, true];
  for (const isRow of [true, false]) {
    for (let i = 0; i < size; i++) {
      const line = [];
      for (let j = 0; j < size; j++) line.push(isRow ? matrix[i][j] : matrix[j][i]);
      for (let j = 0; j < size - 10; j++) {
        let eq1 = true;
        let eq2 = true;
        for (let k = 0; k < 11; k++) {
          if (line[j + k] !== pat1[k]) eq1 = false;
          if (line[j + k] !== pat2[k]) eq2 = false;
        }
        if (eq1 || eq2) score += 40;
      }
    }
  }
  // N4: dark-module proportion.
  let dark = 0;
  for (const row of matrix) for (const v of row) if (v) dark += 1;
  const total = size * size;
  const k = total ? Math.floor(Math.abs(dark * 20 - total * 10) / total) : 0;
  score += k * 10;
  return score;
}

// Encode `text` (UTF-8) as a QR matrix (array of arrays of bool).
// Returns null if the text is too long for version 6-L.
function qrModules(text) {
  const data = new TextEncoder().encode(text);
  let version = null;
  for (let v = 1; v < 7; v++) {
    const dataCw = QR_TOTAL[v] - QR_ECC_LEN[v] * QR_BLOCKS[v];
    if (4 + 8 + data.length * 8 + 4 <= dataCw * 8) {
      version = v;
      break;
    }
  }
  if (version === null) return null;
  const size = 17 + 4 * version;
  const dataCw = QR_TOTAL[version] - QR_ECC_LEN[version] * QR_BLOCKS[version];
  // Bit stream: mode 0100, 8-bit length, data, terminator, pad to byte,
  // then 0xEC / 0x11 pad bytes.
  let bits = [];
  for (const b of [0, 1, 0, 0]) bits.push(b);
  for (let i = 7; i >= 0; i--) bits.push((data.length >> i) & 1);
  for (const byte of data) {
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  }
  const cap = dataCw * 8;
  for (let i = 0; i < Math.min(4, cap - bits.length); i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (const b of bits.slice(i, i + 8)) v = (v << 1) | b;
    codewords.push(v);
  }
  let pad = 0xec;
  while (codewords.length < dataCw) {
    codewords.push(pad);
    pad = pad === 0xec ? 0x11 : 0xec;
  }
  // Split into blocks, Reed-Solomon ECC, interleave.
  const eccLen = QR_ECC_LEN[version];
  const nblocks = QR_BLOCKS[version];
  const shortLen = Math.floor(codewords.length / nblocks);
  const blocks = [];
  let idx = 0;
  for (let b = 0; b < nblocks; b++) {
    const ln = shortLen + (b < codewords.length % nblocks ? 1 : 0);
    blocks.push(codewords.slice(idx, idx + ln));
    idx += ln;
  }
  const divisor = rsDivisor(eccLen);
  const eccBlocks = blocks.map((blk) => rsRemainder(blk, divisor));
  const final = [];
  const maxBlock = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxBlock; i++) {
    for (const blk of blocks) {
      if (i < blk.length) final.push(blk[i]);
    }
  }
  for (let i = 0; i < eccLen; i++) {
    for (const blk of eccBlocks) final.push(blk[i]);
  }
  // Function modules + data placement.
  const matrix = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  function setFunc(r, c, dark) {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = dark;
      isFunc[r][c] = true;
    }
  }

  function finder(cr, cc) {
    for (let dr = -4; dr < 5; dr++) {
      for (let dc = -4; dc < 5; dc++) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        // dist 3 = outer dark border, 2 = white ring,
        // 0-1 = dark centre, 4 = white separator.
        setFunc(cr + dr, cc + dc, dist !== 2 && dist !== 4);
      }
    }
  }

  for (const [cr, cc] of [[3, 3], [3, size - 4], [size - 4, 3]]) finder(cr, cc);
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  for (const pos of QR_ALIGN[version]) {
    for (let r = pos - 2; r < pos + 3; r++) {
      for (let c = pos - 2; c < pos + 3; c++) {
        setFunc(r, c, Math.max(Math.abs(r - pos), Math.abs(c - pos)) !== 1);
      }
    }
  }
  setFunc(size - 8, 8, true); // dark module
  // Reserve format-info areas. (8,6) and (6,8) are timing modules,
  // not format info — do not overwrite them. The second copy is
  // row 8 cols size-8..size-1 (8 cells) and col 8 rows
  // size-7..size-1 (7 cells); (size-8, 8) is the dark module,
  // not format info.
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, false);
  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, false);
  // Data bits, zigzag up columns from the bottom right.
  bits = [];
  for (const byte of final) {
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  let col = size - 1;
  while (col >= 1) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (!isFunc[r][c] && bitIdx < bits.length) {
          matrix[r][c] = bits[bitIdx] === 1;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
    col -= 2;
  }
  // Try every mask, keep the lowest penalty.
  let best = null;
  let bestScore = null;
  for (let mask = 0; mask < 8; mask++) {
    const trial = matrix.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && masked(r, c, mask)) trial[r][c] = !trial[r][c];
      }
    }
    const fmt = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      // Format bits are placed MSB first: i=0 is fmt's bit 14.
      const bit = ((fmt >> (14 - i)) & 1) === 1;
      // Top-left copy: row 8 cols 0-5,7,8, then col 8 rows 7,5-0.
      if (i < 6) trial[8][i] = bit;
      else if (i < 8) trial[8][i + 1] = bit;
      else if (i === 8) trial[7][8] = bit;
      else trial[14 - i][8] = bit;
      // Second copy: col 8 rows size-1..size-7, then
      // row 8 cols size-8..size-1.
      if (i < 7) trial[size - 1 - i][8] = bit;
      else trial[8][size - 8 + (i - 7)] = bit;
    }
    const score = penalty(trial);
    if (bestScore === null || score < bestScore) {
      best = trial;
      bestScore = score;
    }
  }
  return best;
}

// QR code for `text` as an SVG string, or '' if too long.
export function qrSvg(text, px = 132) {
  const matrix = qrModules(text);
  if (matrix === null) return '';
  const size = matrix.length;
  const quiet = 4;
  const total = size + quiet * 2;
  const parts = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) parts.push(`M${c + quiet} ${r + quiet}h1v1h-1z`);
    }
  }
  return `<svg width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="订阅二维码"><rect width="${total}" height="${total}" fill="white"/><path fill="black" d="${parts.join('')}"/></svg>`;
}
