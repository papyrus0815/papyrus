import React, { useEffect, useId, useState } from 'react'
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { create } from 'zustand'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { BrandMark, Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { SheetButton } from '@/src/shared/ui/form-fields'
import { type MarkMood, PapyrusMark } from '@/src/shared/ui/papyrus-mark'

export interface DialogButton {
  text: string
  /** cancel 아무 일 없이 닫기 · destructive 되돌리기 어려운 일 */
  style?: 'cancel' | 'destructive'
  onPress?: () => void
}

interface DialogRequest {
  id: number
  title: string
  message?: string
  buttons: DialogButton[]
  mood: MarkMood
}

interface DialogState {
  /** 앞의 것부터 하나씩 */
  queue: DialogRequest[]
  /** 창을 그릴 수 있는 자리 — 맨 뒤(가장 위에 뜬 화면)가 그린다 */
  hosts: string[]
}

const useDialogStore = create<DialogState>(() => ({ queue: [], hosts: [] }))

let nextDialogId = 1

function guessMood(buttons: DialogButton[]): MarkMood {
  if (buttons.length === 0) return 'sorry'
  return buttons.some((button) => button.style === 'destructive')
    ? 'worried'
    : 'happy'
}

/**
 * 앱에서 묻고 알리는 창 — 휴대폰 기본 알림창(`Alert`) 대신 쓴다.
 * 단추를 안 주면 '알겠어요' 하나, 표정을 안 주면 단추를 보고 고른다.
 */
export function showDialog(
  title: string,
  message?: string,
  buttons: DialogButton[] = [],
  mood: MarkMood = guessMood(buttons),
): void {
  const request: DialogRequest = {
    id: nextDialogId++,
    title,
    message,
    buttons: buttons.length > 0 ? buttons : [{ text: '알겠어요' }],
    mood,
  }
  useDialogStore.setState((state) => ({ queue: [...state.queue, request] }))
}

/**
 * 창이 그려지는 자리. 맨 바닥(`base`)에 하나 두고, 위에 따로 뜨는 창에도 하나씩 둔다 —
 * iOS는 이미 뜬 창 뒤쪽 화면에서 새 창을 띄우지 못한다.
 */
export function DialogHost({ base = false }: { base?: boolean }) {
  const hostId = useId()
  const isTopHost = useDialogStore((state) => state.hosts.at(-1) === hostId)
  const current = useDialogStore((state) => state.queue[0])

  useEffect(() => {
    useDialogStore.setState((state) => ({
      hosts: base ? [hostId, ...state.hosts] : [...state.hosts, hostId],
    }))
    return () =>
      useDialogStore.setState((state) => ({
        hosts: state.hosts.filter((host) => host !== hostId),
      }))
  }, [base, hostId])

  if (!isTopHost || !current) return null
  return <DialogCard key={current.id} request={current} />
}

function DialogCard({ request }: { request: DialogRequest }) {
  const { colors } = useTheme()
  const [pop] = useState(() => new Animated.Value(0))
  const { title, message, buttons, mood } = request

  useEffect(() => {
    const popping = Animated.spring(pop, {
      toValue: 1,
      speed: 16,
      bounciness: 9,
      useNativeDriver: true,
    })
    popping.start()
    return () => popping.stop()
  }, [pop])

  const choose = (button?: DialogButton) => {
    // 두 번 눌러도 한 번만
    if (useDialogStore.getState().queue[0]?.id !== request.id) return
    useDialogStore.setState((state) => ({ queue: state.queue.slice(1) }))
    button?.onPress?.()
  }
  const cancelButton = buttons.find((button) => button.style === 'cancel')
  const dismiss = () => {
    // 고를 것이 있는데 그만두는 단추가 없으면 바깥을 눌러 닫지 못한다
    if (cancelButton) choose(cancelButton)
    else if (buttons.length === 1) choose(buttons[0])
  }
  const isRow = buttons.length === 2
  // 세로로 쌓을 때는 그만두기를 맨 아래에
  const ordered =
    isRow || !cancelButton
      ? buttons
      : [...buttons.filter((button) => button !== cancelButton), cancelButton]

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={dismiss}
    >
      <Pressable
        accessible={false}
        onPress={dismiss}
        style={[styles.backdrop, { backgroundColor: colors.bg.overlay }]}
      >
        <Pressable
          accessible={false}
          accessibilityViewIsModal
          onPress={(pressEvent) => pressEvent.stopPropagation()}
          style={[styles.card, { backgroundColor: colors.bg.elevated }]}
        >
          <Animated.View
            style={[
              styles.mark,
              {
                borderColor: colors.bg.elevated,
                transform: [
                  {
                    translateY: pop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [26, 0],
                    }),
                  },
                  {
                    scale: pop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.7, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <PapyrusMark size={76} mood={mood} />
          </Animated.View>
          <Text
            accessibilityRole="header"
            style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}
          >
            {keepWords(title)}
          </Text>
          {message ? (
            <ScrollView style={styles.message} bounces={false}>
              <Text
                style={[
                  Typography.bodyMd,
                  styles.center,
                  { color: colors.text.secondary },
                ]}
              >
                {keepWords(message)}
              </Text>
            </ScrollView>
          ) : null}
          <View style={[styles.actions, isRow && styles.actionsRow]}>
            {ordered.map((button, buttonIndex) => (
              <View key={button.text} style={isRow && styles.flex}>
                <SheetButton
                  label={button.text}
                  tone={
                    button.style === 'cancel'
                      ? 'quiet'
                      : button.style === 'destructive'
                        ? 'danger'
                        : ordered.length > 2 && buttonIndex > 0
                          ? 'quiet'
                          : 'primary'
                  }
                  onPress={() => choose(button)}
                />
              </View>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const MARK_BOX = 96

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.xl,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    maxHeight: '80%',
    borderRadius: Radii.xl,
    paddingHorizontal: Space.xl,
    paddingBottom: Space.xl,
    marginTop: MARK_BOX / 2,
  },
  // 카드 위로 얼굴을 내민다
  mark: {
    alignSelf: 'center',
    width: MARK_BOX,
    height: MARK_BOX,
    marginTop: -MARK_BOX / 2,
    borderRadius: MARK_BOX / 2,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BrandMark.background,
  },
  title: { textAlign: 'center', fontWeight: '800', marginTop: 12 },
  message: { flexGrow: 0, flexShrink: 1, marginTop: 6 },
  actions: { gap: 8, marginTop: 20 },
  actionsRow: { flexDirection: 'row', gap: 10 },
})
