// bun postcards.ts — close-ups for the trip picker, sharper than the finest map tiles.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { stage } from './stage';

const output = `${import.meta.dir}/../../assets/scene/postcards`;
await mkdir(output, { recursive: true });
const scene = await stage();
try {
  // Picture metres, with room above each landmark for the direction button.
  for (const [place, x, v, width] of [
    ['kojori', -9125, 2996, 430],
    ['tbilisi', 505, 59, 510],
  ] as const) {
    const chunk = { x0: x - width / 2, x1: x + width / 2, v0: v - width / 3, v1: v + width / 3 };
    const looks = ['day', 'evening', 'winter', 'winternight'];
    // The river is below every selectable snow line, the fortress above them all.
    if (place === 'tbilisi') looks.push('winterbare', 'winternightbare');
    for (const look of looks) {
      const { full } = await scene.shot(chunk, look, 1440 / width);
      await sharp(full).resize(1200, 800).avif({ quality: 61 }).toFile(`${output}/${place}-${look}.avif`);
    }
  }
} finally {
  await scene.close();
}
