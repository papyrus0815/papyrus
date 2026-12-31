import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Tabs } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'

function TabPillIcon({
  name,
  color,
  focused,
  activeBg,
}: {
  name: keyof typeof Ionicons.glyphMap
  color: string
  focused: boolean
  activeBg: string
}) {
  return (
    <View
      style={[
        styles.iconPill,
        focused && { backgroundColor: activeBg },
      ]}
    >
      <Ionicons name={name} size={19} color={color} />
    </View>
  )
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
          backgroundColor: colors.bg.elevated,
          borderTopColor: colors.border.default,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 62 + bottomPad,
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
            <TabPillIcon
              name={focused ? 'home' : 'home-outline'}
              color={color}
              focused={focused}
              activeBg={colors.brand.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: '사건',
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name={focused ? 'book' : 'book-outline'}
              color={color}
              focused={focused}
              activeBg={colors.brand.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="persons"
        options={{
          title: '인물',
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name={focused ? 'people' : 'people-outline'}
              color={color}
              focused={focused}
              activeBg={colors.brand.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="atlas"
        options={{
          title: '국가',
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name={focused ? 'globe' : 'globe-outline'}
              color={color}
              focused={focused}
              activeBg={colors.brand.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: '내 서재',
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name={focused ? 'person-circle' : 'person-circle-outline'}
              color={color}
              focused={focused}
              activeBg={colors.brand.primarySoft}
            />
          ),
        }}
      />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  iconPill: {
    width: 42,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
