import { ExpoConfig, ConfigContext } from "expo/config";
import { androidVersionCode, iosBuildNumber, version } from "./app-version";

// Only register the Sentry build plugin when the organisation/project are
// known. The runtime SDK works without it; the plugin is what uploads source
// maps and dSYMs for readable stack traces.
const sentryPlugin: [string, Record<string, string>] | null =
  process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? [
        "@sentry/react-native/expo",
        {
          url: "https://sentry.io/",
          organization: process.env.SENTRY_ORG,
          project: process.env.SENTRY_PROJECT,
        },
      ]
    : null;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "DoPlan",
  slug: "doplan",
  version,
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "doplan",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    usesAppleSignIn: true,
    bundleIdentifier: "com.doplan.doplan",
    buildNumber: iosBuildNumber,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon.png",
      backgroundColor: "#F4F6F3",
    },
    edgeToEdgeEnabled: true,
    versionCode: androidVersionCode,
    package: "com.doplan.doplan",
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-apple-authentication",
    "expo-notifications",
    ...(sentryPlugin ? [sentryPlugin] : []),
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#F4F6F3",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: {
      projectId: "7f860522-b94f-4dbb-b403-9cf63e7b3bce",
    },
  },
});
