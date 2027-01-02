import React from 'react'
import { StyleSheet } from 'react-native'
import { Tabs } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'

function TabIcon({
  name,
  color,
}: {
  name: keyof typeof Ionicons.glyphMap
  color: string
}) {
  return <Ionicons name={name} size={24} color={color} />
}

export default function TabsLayout() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const bottomPad = Math.max(insets.bottom, 8)

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          haptics.selection()
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand.primary,
        tabBarInactiveTintColor: colors.text.muted,
        tabBarStyle: {
          backgroundColor: colors.bg.canvas,
          borderTopColor: colors.border.default,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 58 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '홈',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'home' : 'home-outline'}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="atlas"
        options={{
          title: '국가',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'globe' : 'globe-outline'}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="persons"
        options={{
          title: '인물',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'people' : 'people-outline'}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: '사건',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'book' : 'book-outline'}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: '내 서재',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'person-circle' : 'person-circle-outline'}
              color={color}
            />
          ),
        }}
      />
    </Tabs>
  )
}
