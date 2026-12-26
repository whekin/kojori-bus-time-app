// The bus and the signs of the notification about a followed bus (modules/bus-follow), from the same models as the map's:
//   bun notification.ts [--preview]
// Frames are cut to what is drawn: Android gives the bus 40 by 20 dp and the sign 20 by 20, and crops whatever is wider.
import sharp from 'sharp';
import { stage } from './stage';

const preview = Bun.argv.includes('--preview');
const RES = preview ? 'out' : '../../modules/bus-follow/android/src/main/res';
/** Drawn large and brought down, so that thin lines stay clean. */
const PX = 60;
/** Heights in pixels at four pixels a dp. A bus is 20 dp tall on Android 16 and about 30 where the app draws the road itself. */
const BUS = 120, PLATE = 80, POST = 176;
const s = await stage();
async function drawn(kind: string, look: string, turn = 0) {
  const box = { w: 16, h: 22, anchor: 0.86, bare: true };
  const png = Buffer.from(await s.call('prop', kind, look, turn, box, PX) as string, 'base64');
  return sharp(png).trim({ threshold: 1 }).png().toBuffer();
}
/** Nobody sees this bus, it is only expected: the same one, washed out into the ground of a notification. Not see-through, as the road runs behind it. */
async function washedOut(png: Buffer, night: boolean) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const ground = night ? 74 : 240, share = night ? 0.42 : 0.55;
  for (let i = 0; i < data.length; i += 4) {
    const grey = data[i]! * .3 + data[i + 1]! * .59 + data[i + 2]! * .11;
    for (let k = 0; k < 3; k++) data[i + k] = (data[i + k]! * .35 + grey * .65) * share + ground * (1 - share);
  }
  return sharp(data, { raw: info }).png().toBuffer();
}
/** The round plate alone, without its post. */
async function plate(png: Buffer) {
  const { width } = await sharp(png).metadata();
  return sharp(png).extract({ left: 0, top: 0, width: width!, height: width! }).png().toBuffer();
}
for (const [look, night] of [['day', ''], ['evening', '-night']] as const) {
  const put = async (name: string, png: Buffer, height: number) => {
    const file = `${RES}/drawable${night}-xxxhdpi/follow_${name}.webp`;
    const out = await sharp(png).resize({ height, kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 95, effort: 6 }).toBuffer({ resolveWithObject: true });
    await Bun.write(file, out.data);
    console.log(file.split('/res/').pop(), `${out.info.width}x${out.info.height}`, `${(out.data.length / 1024).toFixed(1)} KB`);
  };
  for (const kind of ['bus', 'minibus']) {
    const driving = await drawn(kind, look);
    await put(kind, driving, BUS);
    await put(`${kind}_expected`, await washedOut(driving, night !== ''), BUS);
    await put(`${kind}_parked`, await drawn(`${kind}-parked`, look), BUS);
  }
  const mine = await drawn('here-bus', look), first = await drawn('stop-bus', look);
  // By day the posts are lighter, which a dark notification needs even more.
  await put('sign', night ? await drawn('here-bus', 'day') : mine, POST);
  await put('sign_plate', await plate(mine), PLATE);
  await put('sign_first', night ? await drawn('stop-bus', 'day') : first, POST);
  await put('sign_first_plate', await plate(first), PLATE);
}
await s.close();
