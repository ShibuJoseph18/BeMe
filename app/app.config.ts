import type { ExpoConfig } from "expo/config";
const config: ExpoConfig = {
  name: "BeMe",
  slug: "beme",
  version: "0.2.0",
  scheme: "beme",
  orientation: "default",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  android: {
    package: "dev.beme.companion",
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#8792EE",
    },
    permissions: ["INTERNET"],
    blockedPermissions: [
      "android.permission.READ_MEDIA_AUDIO",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.SCHEDULE_EXACT_ALARM",
      "android.permission.USE_EXACT_ALARM",
    ],
  },
  ios: {
    bundleIdentifier: "dev.beme.companion",
    supportsTablet: true,
    infoPlist: {
      NSCameraUsageDescription: "Add a photo to your personal history.",
      NSPhotoLibraryUsageDescription:
        "Choose a photo or video to add to your history.",
    },
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-asset",
    "expo-font",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 150,
        backgroundColor: "#FFFDF6",
      },
    ],
    [
      "expo-notifications",
      { icon: "./assets/notification-icon.png", color: "#555CCD" },
    ],
    [
      "expo-audio",
      {
        microphonePermission: "Record a voice entry when you tap Record.",
        enableBackgroundRecording: false,
        enableBackgroundPlayback: false,
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "Choose media to add to your history.",
        cameraPermission: "Take a photo for your history.",
        microphonePermission: "Record a voice entry when you tap Record.",
      },
    ],
    [
      "expo-build-properties",
      {
        android: {
          minSdkVersion: 26,
          buildArchs: ["arm64-v8a", "x86_64"],
          enableMinifyInReleaseBuilds: false,
        },
      },
    ],
    "./plugins/with-private-storage",
  ],
  experiments: { typedRoutes: true },
  extra: {},
};
export default config;
