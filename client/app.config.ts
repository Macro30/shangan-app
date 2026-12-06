import { ExpoConfig, ConfigContext } from 'expo/config';
const withAndroidSigning = require('./plugins/withAndroidSigning') as ConfigPlugin;
const appName = '上岸';
const slugAppName = 'shangan-debt-tracker';

export default ({ config }: ConfigContext): ExpoConfig => {
  return {
    ...config,
    "name": appName,
    "slug": slugAppName,
    "version": "1.0.0",
    "orientation": "portrait",
    "icon": "./assets/images/icon.png",
    "scheme": "shangan",
    "userInterfaceStyle": "automatic",
    "newArchEnabled": true,
    "jsEngine": "hermes",
    "ios": {
      "supportsTablet": true,
      "bundleIdentifier": "com.shangan.debttracker"
    },
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/images/adaptive-icon.png",
        "backgroundColor": "#FFFFFF"
      },
      "package": "com.shangan.debttracker"
    },
    "web": {
      "bundler": "metro",
      "output": "single",
      "favicon": "./assets/images/favicon.png"
    },
    "plugins": [
      process.env.EXPO_PUBLIC_BACKEND_BASE_URL ? [
        "expo-router",
        {
          "origin": process.env.EXPO_PUBLIC_BACKEND_BASE_URL
        }
      ] : 'expo-router',
      [
        "expo-splash-screen",
        {
          "image": "./assets/images/splash-icon.png",
          "imageWidth": 220,
          "resizeMode": "contain",
          "backgroundColor": "#FFFFFF"
        }
      ],
      [
        "expo-image-picker",
        {
          "photosPermission": `允许负债还款管家App访问您的相册，以便您上传或保存图片。`,
          "cameraPermission": `允许负债还款管家App使用您的相机，以便您直接拍摄照片上传。`,
          "microphonePermission": `允许负债还款管家App访问您的麦克风，以便您拍摄带有声音的视频。`
        }
      ],
      [
        "expo-location",
        {
          "locationWhenInUsePermission": `负债还款管家App需要访问您的位置以提供周边服务及导航功能。`
        }
      ],

        [
          "expo-build-properties",
          {
            android: {
              buildArchs: ["arm64-v8a"],
              enableMinifyInReleaseBuilds: true,
              enableShrinkResourcesInReleaseBuilds: true
            }
          }
        ],
        [
          withAndroidSigning,
          {
            // 路径是相对于 android/app/build.gradle
            storeFile: "../../keystores/shangan.jks",
            storePassword: "dev76503",
            keyAlias: "shangan-key",
            keyPassword: "dev76503"
          }
        ]
    ],
    "experiments": {
      "typedRoutes": true
    }
  }
}
