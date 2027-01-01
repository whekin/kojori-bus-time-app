import '@expo/metro-runtime';
import { AppRegistry } from 'react-native';

import { language } from './seed';
import { Demo } from './app';
import { DEMO_WORDS } from './words';

document.documentElement.lang = language;
document.title = DEMO_WORDS[language].title;
AppRegistry.registerComponent('main', () => Demo);
// On the web the root is an element, whatever the types of the phones say.
AppRegistry.runApplication('main', { initialProps: {}, rootTag: document.getElementById('root') as never });
