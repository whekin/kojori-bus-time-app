/**
 * A QR code for a short text, as rows of dark (true) and light squares. Bytes, error correction M, versions 1 to 10:
 * up to 213 letters. After ISO/IEC 18004.
 */

/** For each version: error correction bytes in a block, then blocks and data bytes of each kind. */
const BLOCKS: [ec: number, ...groups: [count: number, data: number][]][] = [
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
];
/** Where the small squares that keep a code straight stand. */
const ALIGNED = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, value = 1; i < 255; i += 1) {
  EXP[i] = value;
  EXP[i + 255] = value;
  LOG[value] = i;
  value = (value << 1) ^ (value & 128 ? 0x11d : 0);
}
const times = (a: number, b: number) => a && b ? EXP[LOG[a]! + LOG[b]!]! : 0;

function errorCorrection(data: number[], length: number) {
  let divisor = [1];
  for (let i = 0; i < length; i += 1) {
    divisor = [...divisor, 0].map((value, at) => value ^ times(divisor[at - 1] ?? 0, EXP[i]!));
  }
  const rest = [...data, ...Array<number>(length).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const lead = rest[i]!;
    divisor.forEach((value, at) => { rest[i + at]! ^= times(value, lead); });
  }
  return rest.slice(data.length);
}

/** All bytes in the order they are drawn, the blocks laid between each other. */
function codewords(bytes: number[], version: number) {
  const [ec, ...groups] = BLOCKS[version - 1]!;
  const sizes = groups.flatMap(([count, data]) => Array<number>(count).fill(data));
  const room = sizes.reduce((sum, size) => sum + size, 0);
  const bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach(byte => put(byte, 8));
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < room * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: room }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((value, bit) => value * 2 + bit, 0));
  let from = 0;
  const blocks = sizes.map(size => data.slice(from, from += size));
  const checks = blocks.map(block => errorCorrection(block, ec));
  const woven = (all: number[][]) => Array.from({ length: Math.max(...all.map(({ length }) => length)) }, (_, i) => all.flatMap(block => block[i] ?? [])).flat();
  return [...woven(blocks), ...woven(checks)];
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

function remainder(value: number, by: number, length: number) {
  let rest = value << length;
  for (let i = 31 - length; i >= 0; i -= 1) if ((rest >> (i + length)) & 1) rest ^= by << i;
  return rest;
}

/** How hard a pattern is to read: long runs, blocks of one colour, false corners, too much of either colour. */
function penalty(rows: boolean[][]) {
  const size = rows.length;
  let sum = 0;
  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    for (const line of [rows[y]!, rows.map(row => row[y]!)]) {
      let run = 1;
      for (let i = 1; i <= size; i += 1) {
        if (i < size && line[i] === line[i - 1]) run += 1;
        else {
          if (run >= 5) sum += run - 2;
          run = 1;
        }
      }
      const text = line.map(Number).join('');
      for (const corner of ['10111010000', '00001011101']) for (let at = text.indexOf(corner); at >= 0; at = text.indexOf(corner, at + 1)) sum += 40;
    }
    for (let x = 0; x < size; x += 1) {
      if (rows[y]![x]) dark += 1;
      if (x && y && rows[y]![x] === rows[y]![x - 1] && rows[y]![x] === rows[y - 1]![x] && rows[y]![x] === rows[y - 1]![x - 1]) sum += 3;
    }
  }
  return sum + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
}

/** Null when the text is too long for a code a phone reads off a screen at once. */
export function qrCode(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  const version = BLOCKS.findIndex(([, ...groups], i) => groups.reduce((sum, [count, data]) => sum + count * data, 0) - (i < 9 ? 2 : 3) >= bytes.length) + 1;
  if (!version) return null;
  const size = version * 4 + 17;
  const rows = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    rows[y]![x] = dark;
    fixed[y]![x] = true;
  };
  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
    }
  }
  const lines = ALIGNED[version - 1]!;
  const last = lines.length - 1;
  lines.forEach((cy, row) => lines.forEach((cx, column) => {
    if ((!row && !column) || (!row && column === last) || (row === last && !column)) return;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (version >= 7) {
    const bits = (version << 12) | remainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i += 1) {
      const [near, far] = [Math.floor(i / 3), size - 11 + (i % 3)];
      set(far, near, ((bits >> i) & 1) === 1);
      set(near, far, ((bits >> i) & 1) === 1);
    }
  }
  /** Says which mask is on. M is 0 in the two bits before it. */
  const format = (mask: number) => {
    const bits = ((mask << 10) | remainder(mask, 0x537, 10)) ^ 0x5412;
    const bit = (i: number) => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 6; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);

  const words = codewords(bytes, version);
  let at = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y]![x]) continue;
        rows[y]![x] = at < words.length * 8 && ((words[at >> 3]! >> (7 - (at & 7))) & 1) === 1;
        at += 1;
      }
    }
  }

  const flip = (mask: number) => rows.forEach((row, y) => row.forEach((_, x) => { if (!fixed[y]![x] && MASKS[mask]!(x, y)) row[x] = !row[x]; }));
  let best = { mask: 0, score: Infinity };
  for (let mask = 0; mask < 8; mask += 1) {
    flip(mask);
    format(mask);
    const score = penalty(rows);
    if (score < best.score) best = { mask, score };
    flip(mask);
  }
  flip(best.mask);
  format(best.mask);
  return rows;
}
