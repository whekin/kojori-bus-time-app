/** Google's encoded polyline, as TTC sends the road of a line. */
export function encodePolyline(points: { latitude: number; longitude: number }[]) {
  let before = [0, 0];
  return points.map(({ latitude, longitude }) => {
    const at = [Math.round(latitude * 1e5), Math.round(longitude * 1e5)];
    const text = at.map((value, index) => {
      const step = value - before[index]!;
      let left = step < 0 ? ~(step << 1) : step << 1, out = '';
      for (; left >= 0x20; left >>= 5) out += String.fromCharCode((0x20 | (left & 0x1f)) + 63);
      return out + String.fromCharCode(left + 63);
    }).join('');
    before = at;
    return text;
  }).join('');
}
