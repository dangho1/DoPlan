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

// Universal links are opt-in until the production domain is decided (see
// WORKPLAN external prerequisites). When APP_LINK_HOST is set, the iOS
// associated-domains entitlement and the Android verified intent filter are
// generated for that host, and `https://<host>/auth/callback` opens the app.
const appLinkHost = process.env.APP_LINK_HOST?.trim() || null;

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
  // The permission pop-ups come from iOS, not from lib/i18n.ts.
  locales: {
    en: "./locales/en.json",
    sv: "./locales/sv.json",
  },
  ios: {
    supportsTablet: true,
    usesAppleSignIn: true,
    bundleIdentifier: "com.doplan.doplan",
    buildNumber: iosBuildNumber,
    ...(appLinkHost ? { associatedDomains: [`applinks:${appLinkHost}`] } : {}),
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
    // The phone's calendar is only read.
    blockedPermissions: ["android.permission.WRITE_CALENDAR"],
    ...(appLinkHost
      ? {
          intentFilters: [
            {
              action: "VIEW",
              autoVerify: true,
              // Not /guest: guests answer on the web page.
              data: ["/auth", "/invite", "/event"].map((pathPrefix) => ({
                scheme: "https",
                host: appLinkHost,
                pathPrefix,
              })),
              category: ["BROWSABLE", "DEFAULT"],
            },
          ],
        }
      : {}),
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-apple-authentication",
    [
      "expo-audio",
      {
        microphonePermission:
          "DoPlan uses the microphone to record voice messages you send in chat.",
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission:
          "DoPlan opens your photos so you can pick one to share or add to a profile.",
        cameraPermission: "DoPlan uses the camera for pictures you take and send in chat.",
        microphonePermission:
          "DoPlan uses the microphone to record voice messages you send in chat.",
      },
    ],
    [
      "expo-media-library",
      {
        photosPermission:
          "DoPlan opens your photos so you can pick one to share or add to a profile.",
        savePhotosPermission: "DoPlan saves a picture from the chat when you ask it to.",
        isAccessMediaLocationEnabled: false,
        // The chat has its own way to show more pictures.
        preventAutomaticLimitedAccessAlert: true,
        granularPermissions: ["photo"],
      },
    ],
    [
      "expo-contacts",
      {
        contactsPermission:
          "DoPlan imports a contact you choose, so you do not have to retype their details.",
      },
    ],
    [
      "expo-calendar",
      {
        calendarPermission:
          "DoPlan shows the events in your phone's calendar next to your family's. They stay on your phone.",
        // Never asked for, but expo-calendar crashes on launch without it.
        remindersPermission: "DoPlan does not use your reminders.",
      },
    ],
    [
      "expo-notifications",
      {
        icon: "./assets/images/notification-icon.png",
        color: "#2E6B55",
      },
    ],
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
