const { withFinalizedMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const LAYERS = ['background', 'foreground', 'monochrome'];

const ADAPTIVE_ICON = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
${LAYERS.map(layer => `    <${layer} android:drawable="@drawable/gzaap_icon_${layer}"/>`).join('\n')}
</adaptive-icon>
`;

/**
 * Expo only takes PNG layers for the launcher icon, so this puts the vector ones in after
 * every other step. The one-colour layer is what Android tints for Material You. Android 7
 * has no layered icons and keeps the PNG made from `icon`.
 */
module.exports = config => withFinalizedMod(config, ['android', mod => {
  const source = path.join(mod.modRequest.projectRoot, 'assets/brand/android');
  const res = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
  fs.mkdirSync(path.join(res, 'drawable'), { recursive: true });
  for (const layer of LAYERS) {
    fs.copyFileSync(path.join(source, `icon_${layer}.xml`), path.join(res, 'drawable', `gzaap_icon_${layer}.xml`));
  }
  for (const folder of fs.readdirSync(res).filter(name => name.startsWith('mipmap-'))) {
    for (const file of fs.readdirSync(path.join(res, folder))) {
      // Layers and the round copy of a project generated before this plugin.
      if (/^ic_launcher_(foreground|background|monochrome|round)\./.test(file)) fs.rmSync(path.join(res, folder, file));
    }
  }
  const anydpi = path.join(res, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpi, { recursive: true });
  fs.writeFileSync(path.join(anydpi, 'ic_launcher.xml'), ADAPTIVE_ICON);
  return mod;
}]);
