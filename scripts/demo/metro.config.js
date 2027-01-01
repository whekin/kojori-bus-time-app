const { resolve } = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const { resolveRequest } = require('./swaps');

const root = resolve(__dirname, '../..');
const config = getDefaultConfig(__dirname);
// The demo has no code of its own here: it is the app in src with a few modules swapped.
config.watchFolders = [root];
config.resolver.nodeModulesPaths = [resolve(root, 'node_modules')];
// Builds and tools of the repository, which are nothing to the demo. Packages have folders of these names too.
const outside = ['dist', 'android', 'ios', 'scripts/miniature', 'scripts/icons'].map(folder => new RegExp(`^${resolve(root, folder).replace(/[^\w/]/g, '\\$&')}/.*`));
config.resolver.blockList = [config.resolver.blockList].flat().filter(Boolean).concat(outside);
config.resolver.resolveRequest = resolveRequest;

module.exports = config;
