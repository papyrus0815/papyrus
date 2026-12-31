import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'

const ACCESS_TOKEN_KEY = 'papyrus.auth.access_token'
const API_HOST_OVERRIDE_KEY = 'papyrus.config.api_host'

export async function readAccessToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(ACCESS_TOKEN_KEY)
    }
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
  } catch {
    return null
  }
}

export async function saveAccessToken(token: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(ACCESS_TOKEN_KEY, token)
      return
    }
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token)
  } catch {
    // ignore
  }
}

export async function removeAccessToken(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(ACCESS_TOKEN_KEY)
      return
    }
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
  } catch {
    // ignore
  }
}

export async function readApiHostOverride(): Promise<string | null> {
  try {
    const val = await AsyncStorage.getItem(API_HOST_OVERRIDE_KEY)
    return val?.trim() || null
  } catch {
    return null
  }
}

export async function saveApiHostOverride(url: string | null): Promise<void> {
  try {
    if (!url || !url.trim()) {
      await AsyncStorage.removeItem(API_HOST_OVERRIDE_KEY)
      return
    }
    await AsyncStorage.setItem(API_HOST_OVERRIDE_KEY, url.trim().replace(/\/$/, ''))
  } catch {
    // ignore
  }
}

const LAST_VISITOR_KEY = 'papyrus.auth.last_visitor'

/** 마지막으로 들어온 사람 — 다시 로그인할 때 아이디를 채우고 이름을 부른다. 비밀번호는 남기지 않는다 */
export interface LastVisitor {
  account: string
  name: string
}

export const readLastVisitor = () =>
  readJson<LastVisitor | null>(LAST_VISITOR_KEY, null)

export const saveLastVisitor = (visitor: LastVisitor | null) =>
  writeJson(LAST_VISITOR_KEY, visitor)

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore
  }
}
