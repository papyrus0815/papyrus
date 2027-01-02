import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { useLocalSearchParams } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  aiApi,
  countriesApi,
  dynastiesApi,
  historicalCountriesApi,
  personsApi,
  qk,
  uploadApi,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { formatEraSpan, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords, formatPersonDisplayName } from '@/src/shared/lib/text'
import { useBackPress } from '@/src/shared/lib/use-back-press'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { DialogHost, showDialog } from '@/src/shared/ui/dialog'
import { ActionSheet } from '@/src/shared/ui/action-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import { LineField, TextAddButton } from '@/src/shared/ui/form-fields'
import { FormStepFooter } from '@/src/shared/ui/form-step-footer'
import {
  FormStepHeader,
  type FormStepItem,
  StepQuestion,
} from '@/src/shared/ui/form-step-header'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { LoadingState, ScreenHeader } from '@/src/shared/ui/primitives'
import { StoryBlock, StorySection } from '@/src/shared/ui/story-fields'
import {
  type AiFillResult,
  AiFillSheet,
} from '@/src/widgets/ai-assist/ai-fill-sheet'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { NationPicker } from '@/src/widgets/event-form/nation-picker'
import { KinPicker } from '@/src/widgets/person-detail/kin-picker'
import { AliasSection } from '@/src/widgets/person-form/alias-section'
import {
  BelongStep,
  type NationView,
  type ParentRole,
} from '@/src/widgets/person-form/belong-step'
import { LifeStep } from '@/src/widgets/person-form/life-step'
import { NameCard } from '@/src/widgets/person-form/name-step'
import {
  applyAiAnswer,
  createPayload,
  draftFromPerson,
  emptyPersonDraft,
  lifeProblem,
  type PersonDraft,
  type PersonSectionDraft,
  updatePayload,
} from '@/src/widgets/person-form/person-draft'

type FormStep = 'name' | 'life' | 'belong' | 'story'

const FORM_STEPS: readonly FormStepItem<FormStep>[] = [
  { key: 'name', label: '이름' },
  { key: 'life', label: '생애' },
  { key: 'belong', label: '소속' },
  { key: 'story', label: '이야기' },
]

const AI_EXAMPLES = ['이순신', '세종대왕', '나폴레옹', '마리 퀴리']
const EMPTY_ALIAS = { nickname: '', type: 'EPITHET' }

export default function PersonFormScreen() {
  const params = useLocalSearchParams<{
    id?: string
    countryId?: string
    dynastyId?: string
    step?: string
  }>()
  const editId = params.id
  const isEdit = Boolean(editId)

  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const scrollRef = useRef<ScrollView>(null)

  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
  })
  const histCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })
  const dynastiesQuery = useQuery({
    queryKey: qk.dynasties.list(),
    queryFn: () => dynastiesApi.getAll(),
  })
  // 부모를 얼굴과 나이로 고르게 — 홈·인물 목록이 이미 받아 둔 것을 같이 쓴다
  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })
  const detailQuery = useQuery({
    queryKey: qk.persons.detail(editId ?? ''),
    queryFn: () => personsApi.getDetail(editId!),
    enabled: isEdit,
  })

  const [step, setStep] = useState<FormStep>(
    FORM_STEPS.find((item) => item.key === params.step)?.key ?? 'name',
  )
  const goToStep = (next: FormStep) => {
    setStep(next)
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  const [initialDraft, setInitialDraft] = useState<PersonDraft>(() =>
    emptyPersonDraft({
      countryId: params.countryId,
      dynastyId: params.dynastyId,
    }),
  )
  const [draft, setDraft] = useState(initialDraft)
  /** 고치기 시작할 때의 기록 — 뒤에서 새로 받아 와도 비교 기준은 그대로 둔다 */
  const [original, setOriginal] = useState<typeof detailQuery.data>(undefined)
  const [pendingAlias, setPendingAlias] = useState(EMPTY_ALIAS)
  // AI가 찾는 동안 더 적은 글을 답이 덮지 않게 가장 새 값을 쥐고 있는다
  const latestDraft = useRef(draft)
  useEffect(() => {
    latestDraft.current = draft
  }, [draft])
  const patch = (partial: Partial<PersonDraft>) =>
    setDraft((previous) => ({ ...previous, ...partial }))

  useEffect(() => {
    if (!isEdit || original || !detailQuery.data) return
    const loaded = draftFromPerson(detailQuery.data)
    setOriginal(detailQuery.data)
    setInitialDraft(loaded)
    setDraft(loaded)
  }, [isEdit, original, detailQuery.data])

  const dirty =
    pendingAlias.nickname.trim().length > 0 ||
    (draft !== initialDraft &&
      JSON.stringify(draft) !== JSON.stringify(initialDraft))

  const [uploadingImage, setUploadingImage] = useState(false)
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [picker, setPicker] = useState<null | 'nation' | 'dynasty'>(null)
  const [parentRole, setParentRole] = useState<ParentRole | null>(null)

  const [aiSheetOpen, setAiSheetOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiResult, setAiResult] = useState<AiFillResult | null>(null)
  const [aiFilled, setAiFilled] = useState<ReadonlySet<string>>(new Set())
  const [beforeAi, setBeforeAi] = useState<PersonDraft | null>(null)

  const personById = useMemo(
    () => new Map((personsQuery.data ?? []).map((person) => [person.id, person])),
    [personsQuery.data],
  )
  const dynastyOptions: PickerOption[] = useMemo(
    () =>
      (dynastiesQuery.data ?? []).map((dynasty) => ({
        id: dynasty.id,
        label: dynasty.name,
        subtitle: dynasty.originPlace,
        imageUrl: dynasty.crestImageUrl ?? dynasty.thumbnailUrl,
        badge: `${dynasty.memberCount}명`,
      })),
    [dynastiesQuery.data],
  )
  const findDynasty = (id?: string | null) =>
    id ? dynastiesQuery.data?.find((dynasty) => dynasty.id === id) : undefined

  const historicalNation = draft.nation?.isHistorical
    ? histCountriesQuery.data?.find((nation) => nation.id === draft.nation?.id)
    : undefined
  const modernNationId = draft.nation?.isHistorical
    ? historicalNation?.parentModernCountryIds?.[0]
    : draft.nation?.id
  const modernNation = countriesQuery.data?.find(
    (nation) => nation.id === modernNationId,
  )
  const nationId = draft.nation?.id
  const nationIds = useMemo(
    () => [nationId, modernNationId].filter((id): id is string => Boolean(id)),
    [nationId, modernNationId],
  )
  const nationView: NationView | null = !draft.nation
    ? null
    : draft.nation.isHistorical
      ? {
          name: historicalNation?.name ?? original?.country?.name ?? '고른 나라',
          emoji: null,
          caption: historicalNation ? formatEraSpan(historicalNation) : undefined,
        }
      : {
          name: modernNation?.name ?? original?.country?.name ?? '고른 나라',
          emoji: modernNation?.flagEmoji ?? null,
          caption: '오늘날',
        }

  const hasName = Boolean(
    draft.name.trim() || draft.surname.trim() || draft.middleName.trim(),
  )
  const displayName = hasName
    ? formatPersonDisplayName({
        ...draft,
        country: {
          defaultNameDisplayOrder: modernNation?.defaultNameDisplayOrder,
        },
      })
    : ''
  const birthYear = draft.birth.isUnknown
    ? null
    : toSignedYear(draft.birth.era, parseInt(draft.birth.year, 10))

  const uploadPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      showDialog('사진을 볼 수 없어요', '설정에서 사진 접근을 허용해 주세요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    })
    const asset = result.assets?.[0]
    if (result.canceled || !asset) return
    setUploadingImage(true)
    try {
      const uploaded = await uploadApi.image({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        category: 'persons',
      })
      patch({ profileImageUrl: uploaded.url })
      haptics.success()
    } catch (err) {
      haptics.error()
      showDialog('사진을 올리지 못했어요', formatErrorMessage(err))
    } finally {
      setUploadingImage(false)
    }
  }

  const withPendingAlias = (source: PersonDraft): PersonDraft => {
    const nickname = pendingAlias.nickname.trim()
    if (!nickname) return source
    return {
      ...source,
      nicknames: [
        ...source.nicknames,
        { nickname, type: pendingAlias.type, reason: '' },
      ],
    }
  }
  const addAlias = () => {
    if (!pendingAlias.nickname.trim()) return
    haptics.light()
    setDraft(withPendingAlias)
    setPendingAlias((previous) => ({ ...previous, nickname: '' }))
  }

  const runAiFill = async (
    promptText: string,
    modelId?: string,
    keepExisting = false,
  ) => {
    if (!promptText.trim() || aiLoading) return
    setAiLoading(true)
    try {
      const answer = await aiApi.assistPersonForm({
        promptOrText: promptText.trim(),
        currentName: draft.name.trim() || undefined,
        currentSurname: draft.surname.trim() || undefined,
        countryId:
          draft.nation && !draft.nation.isHistorical ? draft.nation.id : null,
        historicalCountryId: draft.nation?.isHistorical ? draft.nation.id : null,
        excludePersonId: editId ?? null,
        preferredModel: modelId || (await getPreferredAiModel()),
      })
      const current = latestDraft.current
      const filled = applyAiAnswer(current, answer, aiOverwrite && !keepExisting)
      setBeforeAi(current)
      setDraft(filled.draft)
      setAiFilled(new Set(filled.filledLabels))
      setAiResult({ filledLabels: filled.filledLabels, foundCount: 0 })
      setAiSheetOpen(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      showDialog('AI가 채우지 못했어요', formatErrorMessage(err))
    } finally {
      setAiLoading(false)
    }
  }

  const undoAiFill = () => {
    if (!beforeAi) return
    setDraft(beforeAi)
    setBeforeAi(null)
    setAiFilled(new Set())
    setAiResult(null)
    setAiSheetOpen(false)
    haptics.selection()
  }

  const saveMutation = useMutation({
    mutationFn: async (ready: PersonDraft) => {
      if (!isEdit || !editId) return personsApi.create(createPayload(ready))
      const changes = original
        ? updatePayload(initialDraft, ready, original)
        : null
      if (!changes) return null
      return personsApi.update(editId, {
        ...changes,
        expectedUpdatedAt: original?.updatedAt,
      })
    },
    onSuccess: async (saved) => {
      if (saved) await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
      nav.back()
      if (!isEdit && saved) setTimeout(() => nav.toPersonDetail(saved.id), 80)
    },
    onError: (err) => {
      haptics.error()
      showDialog('저장하지 못했어요', formatErrorMessage(err))
    },
  })

  const handleSubmit = () => {
    if (!draft.name.trim()) {
      goToStep('name')
      showDialog('이름이 비어 있어요', '이름만 적으면 등록할 수 있어요.')
      return
    }
    const problem = lifeProblem(draft)
    if (problem) {
      goToStep('life')
      showDialog('날짜를 확인해 주세요', problem)
      return
    }
    const save = () => saveMutation.mutate(withPendingAlias(draft))
    if (aiFilled.size === 0) {
      save()
      return
    }
    showDialog(
      isEdit ? '이대로 저장할까요?' : '이대로 등록할까요?',
      `${formatPersonDisplayName(draft)}\nAI가 채운 내용이 있으니 한번 읽어 봐 주세요.`,
      [
        { text: '더 볼게요', style: 'cancel' },
        { text: isEdit ? '저장' : '등록', onPress: save },
      ],
    )
  }

  const handleClose = () => {
    if (!dirty) {
      nav.back()
      return
    }
    showDialog('아직 먹이 안 말랐어요', '저장하지 않고 나가면 적은 내용이 사라져요.', [
      { text: '계속 쓰기', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => nav.back() },
    ])
  }
  useBackPress(handleClose)

  const handleReset = () => {
    showDialog('새 두루마리로 바꿀까요?', '지금까지 적은 내용이 모두 사라져요.', [
      { text: '그냥 둘래요', style: 'cancel' },
      {
        text: '모두 지우기',
        style: 'destructive',
        onPress: () => {
          setDraft(initialDraft)
          setPendingAlias(EMPTY_ALIAS)
          setBeforeAi(null)
          setAiFilled(new Set())
          setAiResult(null)
          goToStep('name')
          haptics.warning()
        },
      },
    ])
  }

  const patchSection = (index: number, partial: Partial<PersonSectionDraft>) =>
    patch({
      sections: draft.sections.map((section, sectionIndex) =>
        sectionIndex === index ? { ...section, ...partial } : section,
      ),
    })

  if (isEdit && !original) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader
          title="인물 고치기"
          backIcon="close"
          onBack={() => nav.back()}
        />
        {detailQuery.isError ? (
          <Text
            style={[
              Typography.bodyMd,
              styles.failed,
              { color: colors.text.secondary },
            ]}
          >
            인물을 불러오지 못했어요. 닫았다가 다시 열어 주세요.
          </Text>
        ) : (
          <LoadingState />
        )}
      </SafeAreaView>
    )
  }

  const stepIndex = FORM_STEPS.findIndex((item) => item.key === step)
  const previousStep = FORM_STEPS[stepIndex - 1]
  const nextStep = FORM_STEPS[stepIndex + 1]
  const fullName = [draft.surname.trim(), draft.name.trim()]
    .filter(Boolean)
    .join(' ')
  const fatherDynasty = findDynasty(
    personById.get(draft.father?.id ?? '')?.dynastyId,
  )

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <FormStepHeader
        steps={FORM_STEPS}
        step={step}
        aiLoading={aiLoading}
        onStep={goToStep}
        onClose={handleClose}
        onOpenAi={() => {
          setAiResult(null)
          setAiSheetOpen(true)
        }}
      />

      <KeyboardRoom>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'name' ? (
            <>
              <NameCard
                draft={draft}
                displayName={displayName}
                caption={
                  nationView?.name ??
                  (hasName ? '이름만 적어도 등록할 수 있어요' : '아는 이름만 적으세요')
                }
                aiFilled={aiFilled}
                uploading={uploadingImage}
                quickFill={
                  !isEdit && draft.name.trim().length >= 2 && aiFilled.size === 0
                    ? {
                        loading: aiLoading,
                        onPress: () => void runAiFill(fullName, undefined, true),
                      }
                    : undefined
                }
                onPatch={patch}
                onPhoto={() =>
                  draft.profileImageUrl
                    ? setPhotoMenuOpen(true)
                    : void uploadPhoto()
                }
              />
              <AliasSection
                aliases={draft.nicknames}
                pending={pendingAlias}
                onPending={setPendingAlias}
                onAdd={addAlias}
                onChange={(nicknames) => patch({ nicknames })}
              />
            </>
          ) : null}

          {step === 'life' ? (
            <LifeStep draft={draft} aiFilled={aiFilled} onPatch={patch} />
          ) : null}

          {step === 'belong' ? (
            <BelongStep
              draft={draft}
              nation={nationView}
              dynasty={findDynasty(draft.dynastyId)}
              fatherDynasty={fatherDynasty}
              personById={personById}
              onPatch={patch}
              onPickNation={() => setPicker('nation')}
              onPickDynasty={() => setPicker('dynasty')}
              onPickParent={setParentRole}
            />
          ) : null}

          {step === 'story' ? (
            <>
              <StepQuestion>어떻게 살았나요?</StepQuestion>
              <View>
                <StoryBlock
                  first
                  label="생애"
                  aiFilled={aiFilled.has('생애')}
                  value={draft.biography}
                  onChangeText={(biography) => patch({ biography })}
                  placeholder="어떤 사람이었나요"
                />
                {draft.sections.map((section, sectionIndex) => (
                  <StorySection
                    key={section.id ?? `new-${sectionIndex}`}
                    order={sectionIndex + 1}
                    title={section.title}
                    content={section.content}
                    contentPlaceholder="그때 무엇을 했나요"
                    onTitle={(title) => patchSection(sectionIndex, { title })}
                    onContent={(content) =>
                      patchSection(sectionIndex, { content })
                    }
                    onRemove={() =>
                      patch({
                        sections: draft.sections.filter(
                          (_, index) => index !== sectionIndex,
                        ),
                      })
                    }
                  />
                ))}
                <TextAddButton
                  label="단락 더하기"
                  onPress={() =>
                    patch({
                      sections: [...draft.sections, { title: '', content: '' }],
                    })
                  }
                />
              </View>
              <DetailSection title="역사에 끼친 영향">
                <LineField
                  first
                  label="0부터 100까지"
                  aiFilled={aiFilled.has('영향력')}
                  value={draft.influence}
                  onChangeText={(influence) =>
                    patch({
                      influence: influence.replace(/[^0-9]/g, '').slice(0, 3),
                    })
                  }
                  keyboardType="number-pad"
                  placeholder="예: 85"
                />
              </DetailSection>
            </>
          ) : null}

          {!isEdit && dirty ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleReset}
              hitSlop={6}
              style={styles.reset}
            >
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                모두 지우고 처음부터
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <FormStepFooter
          onPrevious={
            previousStep && !isEdit
              ? () => goToStep(previousStep.key)
              : undefined
          }
          onNext={
            nextStep && !isEdit ? () => goToStep(nextStep.key) : undefined
          }
          submitLabel={isEdit ? '저장' : '인물 등록'}
          saving={saveMutation.isPending || uploadingImage}
          onSubmit={handleSubmit}
        />
      </KeyboardRoom>

      <AiFillSheet
        question="누구인가요?"
        promptLabel="AI에게 물을 인물"
        placeholder={keepWords('이름만 적거나, 읽던 글을 그대로 붙여 넣으세요')}
        examples={AI_EXAMPLES}
        visible={aiSheetOpen}
        loading={aiLoading}
        seedText={fullName}
        overwrite={aiOverwrite}
        result={aiResult}
        onOverwrite={setAiOverwrite}
        onRun={(promptText, modelId) => void runAiFill(promptText, modelId)}
        onUndo={beforeAi ? undoAiFill : undefined}
        onClose={() => setAiSheetOpen(false)}
      />

      <ActionSheet
        visible={photoMenuOpen}
        title="사진"
        actions={[
          {
            key: 'change',
            label: '다른 사진으로 바꾸기',
            icon: 'image-outline',
            onPress: () => void uploadPhoto(),
          },
          {
            key: 'remove',
            label: '사진 빼기',
            icon: 'trash-outline',
            danger: true,
            onPress: () => patch({ profileImageUrl: null }),
          },
        ]}
        onClose={() => setPhotoMenuOpen(false)}
      />

      <NationPicker
        single
        title="어느 나라 사람인가요?"
        visible={picker === 'nation'}
        modernCountries={countriesQuery.data ?? []}
        historicalCountries={histCountriesQuery.data ?? []}
        pickedUids={
          new Set(
            draft.nation
              ? [`${draft.nation.isHistorical ? 'hc' : 'c'}-${draft.nation.id}`]
              : [],
          )
        }
        eventYear={birthYear}
        onToggle={(nation) =>
          patch({
            nation: { id: nation.id, isHistorical: nation.isHistorical },
          })
        }
        onClose={() => setPicker(null)}
      />

      <EntityPickerModal
        visible={picker === 'dynasty'}
        title="어느 가문인가요?"
        options={dynastyOptions}
        selectedId={draft.dynastyId}
        onSelect={(option) => patch({ dynastyId: option?.id ?? null })}
        onClose={() => setPicker(null)}
      />

      <KinPicker
        role={parentRole}
        persons={personsQuery.data ?? []}
        loading={personsQuery.isLoading}
        selfId={editId}
        birthYear={birthYear}
        surname={draft.surname.trim()}
        nationIds={nationIds}
        dynastyId={draft.dynastyId}
        pickedId={parentRole ? draft[parentRole]?.id : undefined}
        onPick={({ name, person }) => {
          if (parentRole && person) patch({ [parentRole]: { id: person.id, name } })
        }}
        onClose={() => setParentRole(null)}
      />
      <DialogHost />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    padding: Space.lg,
    paddingTop: Space.sm,
    paddingBottom: 32,
    gap: Space.md,
  },
  failed: { padding: Space.lg },
  reset: { alignSelf: 'center', paddingVertical: 10 },
})
