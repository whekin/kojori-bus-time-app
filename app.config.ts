import { ConfigContext, ExpoConfig } from 'expo/config';

function dateVersion(): { version: string; buildNumber: string; versionCode: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const version = `${y}.${m}.${d}`;
  const code = Number(`${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}00`);
  return { version, buildNumber: String(code), versionCode: code };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  // In production builds, use the stamped values from app.json.
  // In dev, compute from today's date so it's always fresh.
  const isDev = process.env.NODE_ENV !== 'production';
  const v = isDev ? dateVersion() : null;

  const updateChannel = process.env.EXPO_UPDATE_CHANNEL;

  const legalBaseUrl = 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play';
  const websiteUrl = 'https://gzaap.whekin.dev';

  return {
    ...config,
    name: config.name!,
    slug: config.slug!,
    version: v?.version ?? config.version,
    updates: {
      ...config.updates,
      ...(updateChannel
        ? {
            requestHeaders: {
              ...config.updates?.requestHeaders,
              'expo-channel-name': updateChannel,
            },
          }
        : {}),
    },
    ios: {
      ...config.ios,
      buildNumber: v?.buildNumber ?? config.ios?.buildNumber,
    },
    android: {
      ...config.android,
      versionCode: v?.versionCode ?? config.android?.versionCode,
    },
    // The web build serves the app under /app so the landing page can own /.
    // Native builds keep an empty base URL.
    experiments: {
      ...config.experiments,
      ...(process.env.GZAAP_WEB_BASE_URL ? { baseUrl: process.env.GZAAP_WEB_BASE_URL } : {}),
    },
    plugins: [
      ...(config.plugins ?? []),
      'expo-localization',
      './plugins/with-android-vector-icon',
      './plugins/with-ios-widget',
      './plugins/with-ios-pod-deployment-target',
      // MapLibre Native draws every map; tiles come from OpenFreeMap, so no
      // provider key is needed on any platform.
      '@maplibre/maplibre-react-native',
    ],
    extra: {
      ...config.extra,
      release: {
        appName: config.name,
        packageName: config.android?.package,
        storeListingUrl: 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play/store-listing.md',
        privacyPolicyUrl: `${websiteUrl}/privacy`,
        termsOfServiceUrl: `${websiteUrl}/terms`,
        dataSafetyUrl: 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play/data-safety.md',
        contentRatingUrl: 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play/content-rating.md',
        appAccessUrl: 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play/app-access.md',
        releaseChecklistUrl: 'https://github.com/whekin/kojori-bus-time-app/blob/main/release/google-play/release-checklist.md',
      },
      legal: {
        privacyPolicyUrl: `${websiteUrl}/privacy`,
        supportUrl: 'https://github.com/whekin/kojori-bus-time-app/issues',
        websiteUrl: `${websiteUrl}/`,
        termsOfServiceUrl: `${websiteUrl}/terms`,
      },
    },
  };
};
