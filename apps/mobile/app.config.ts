import type { ConfigContext, ExpoConfig } from 'expo/config'

type AppVariant = 'development' | 'preview' | 'production'

function resolveVariant(): AppVariant {
  const raw = process.env.APP_VARIANT?.trim().toLowerCase()
  if (raw === 'development' || raw === 'preview' || raw === 'production') {
    return raw
  }
  return 'production'
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant()
  const isDevVariant = variant === 'development'

  // EXPO_PUBLIC_ALLOW_CLEARTEXT=false 로 명시하면 HTTP 평문 통신을 잠글 수 있음
  // 기본값: preview/development는 true, production도 사설/온프레미스 서버 연결을 고려해 기본 허용하되 명시적 비활성화 지원
  const allowCleartext =
    process.env.EXPO_PUBLIC_ALLOW_CLEARTEXT !== undefined
      ? process.env.EXPO_PUBLIC_ALLOW_CLEARTEXT !== 'false'
      : true

  // iOS App Store 심사 안전성: production에서는 NSAllowsLocalNetworking만 활성화하고
  // preview/development 또는 명시적 요청 시에만 NSAllowsArbitraryLoads 허용
  const allowIosArbitraryHttp =
    variant !== 'production' || process.env.EXPO_PUBLIC_IOS_ALLOW_HTTP === 'true'

  const baseBundleId = config.ios?.bundleIdentifier ?? 'com.papyrus.mobile'
  const baseAndroidPkg = config.android?.package ?? 'com.papyrus.mobile'

  const bundleIdentifier = isDevVariant ? `${baseBundleId}.dev` : baseBundleId
  const androidPackage = isDevVariant ? `${baseAndroidPkg}.dev` : baseAndroidPkg
  const appName = isDevVariant ? 'Papyrus (Dev)' : (config.name ?? 'Papyrus')

  const existingPlugins = config.plugins ?? []

  return {
    ...config,
    name: appName,
    slug: config.slug ?? 'papyrus-mobile',
    ios: {
      ...config.ios,
      bundleIdentifier,
      infoPlist: {
        ...config.ios?.infoPlist,
        CFBundleDisplayName: appName,
        ITSAppUsesNonExemptEncryption: false,
        NSAppTransportSecurity: {
          NSAllowsLocalNetworking: true,
          ...(allowIosArbitraryHttp ? { NSAllowsArbitraryLoads: true } : {}),
        },
      },
    },
    android: {
      ...config.android,
      package: androidPackage,
    },
    plugins: [
      ...existingPlugins,
      ['./plugins/with-papyrus-build', { allowCleartext }],
    ],
    extra: {
      ...config.extra,
      appVariant: variant,
      defaultApiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || '',
    },
  }
}
