/**
 * 등록 모달 공용 컴포넌트 (솔리드 스킨) — 글래스 `<Modal>`의 register-shell 판.
 *
 * 동작 레이어(Esc·body 스크롤락·초기 포커스·focus trap·포커스 복원)는 글래스 `<Modal>`과
 * 동일하게 `useModalBehavior` 훅을 공유한다. 차이는 시각 스킨(솔리드 12px·정제 그림자)과
 * 박스 모델(width·minHeight·고정 height), 그리고 AnimatePresence exit 애니메이션뿐.
 *
 * 기존 register-shell 모달들이 각자 구현하던 createPortal·Esc·스크롤락·aria 보일러플레이트를
 * 흡수한다. 본문은 `PersonRegisterModalFormScroll`, 하단 고정은 `PersonRegisterModalStickyFooter`를
 * children으로 그대로 사용.
 *
 * **안쪽 등록 폼은 겹창을 만들지 않는다** — `nestChildRegisterModals`를 켠 모달(사건 등록) 안에서
 * 또 다른 RegisterModal(인물 등록 등)이 열리면, 새 오버레이를 띄우지 않고 바깥 모달 박스를 꽉 덮어
 * 그린다. 바깥 폼은 언마운트하지 않고 가리기만 해서 입력값·스크롤이 남고, 안쪽 폼 머리의
 * '← 바깥 폼 제목'(또는 Esc)으로 닫으면 작성하던 그대로 돌아온다. 안쪽 폼도 같은 자리를 다시
 * 제공하므로 몇 겹이든 한 박스 안에서 쌓인다. 고르기 창(국가·날짜 등 `<Modal>`)은 그대로 위에 뜬다.
 *
 * @example
 *   <RegisterModal isOpen={open} onClose={onClose} title="가문 등록" maxWidth="min(720px,96vw)" minHeight="520px">
 *     <PersonRegisterModalFormScroll>…</PersonRegisterModalFormScroll>
 *     <PersonRegisterModalStickyFooter>…</PersonRegisterModalStickyFooter>
 *   </RegisterModal>
 */
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { createPortal } from 'react-dom'

import { AnimatePresence } from 'framer-motion'
import { FiArrowLeft, FiX } from 'react-icons/fi'

import { useModalBehavior } from '@/shared/ui/modal'

import {
  PersonRegisterModalBox,
  PersonRegisterModalCloseBtn,
  PersonRegisterModalHeader,
  PersonRegisterModalOverlay,
  PersonRegisterModalTitle,
  RegisterModalNestedBackBtn,
  RegisterModalNestedHeaderLead,
  RegisterModalNestedSlot,
} from './register-modal-shell'

interface RegisterModalNestingValue {
  /** 안쪽 등록 폼을 그려 넣을 자리 (바깥 박스 안) */
  slot: HTMLElement | null
  /** 안쪽 폼 머리의 '← …' 단추 문구 — 바깥 모달 제목 */
  backLabel: string
  /** 안쪽 폼이 열리고 닫힐 때 바깥 모달에 알린다 */
  setChildOpen: (childId: string, open: boolean) => void
  /**
   * 안쪽 폼이 원하는 상자 크기(null = 닫힘). 바깥 상자가 그 크기로 바뀐다 —
   * 인물 등록이 사건 등록 상자에 그대로 끼워져 늘어나거나 눌리던 문제. 둘 다 WORKSPACE_REGISTER_MODAL_SIZE를
   * 쓰면 크기가 같아 바뀌지 않는다.
   */
  setChildSize: (childId: string, size: NestedBoxSize | null) => void
}

interface NestedBoxSize {
  width: string
  /** 고정 높이를 주지 않은 폼이면 null — 바깥 상자 높이를 그대로 쓴다 */
  height: string | null
}

const NESTED_RESIZE_TRANSITION =
  'width 0.22s cubic-bezier(0.22, 1, 0.36, 1), height 0.22s cubic-bezier(0.22, 1, 0.36, 1), min-height 0.22s cubic-bezier(0.22, 1, 0.36, 1)'

function matchesMedia(query: string, fallback: boolean): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return fallback
  }
  return window.matchMedia(query).matches
}

/**
 * 바깥 상자를 안쪽 폼 크기로 맞춘다(인라인 스타일이라 바깥 모달의 styled 폭·높이보다 우선).
 * 모바일 풀블리드(≤768px)에서는 이미 화면을 꽉 채우므로 손대지 않는다.
 */
function applyNestedBoxSize(box: HTMLElement, size: NestedBoxSize | undefined) {
  const canResize = matchesMedia('(min-width: 769px)', true)
  const next = size && canResize ? size : undefined
  if (!matchesMedia('(prefers-reduced-motion: reduce)', false)) {
    box.style.transition = NESTED_RESIZE_TRANSITION
  }
  box.style.width = next?.width ?? ''
  box.style.height = next?.height ?? ''
  box.style.minHeight = next?.height ?? ''
}

const RegisterModalNestingContext =
  createContext<RegisterModalNestingValue | null>(null)

/** 안쪽 폼은 자기 폭·높이 지정 대신 바깥 박스를 꽉 채운다 — 바깥 박스가 이미 큰 작업 창이다 */
const EMBEDDED_BOX_STYLE = {
  position: 'absolute',
  inset: 0,
  width: 'auto',
  maxWidth: 'none',
  height: 'auto',
  minHeight: 0,
  maxHeight: 'none',
  margin: 0,
  borderRadius: 'inherit',
  boxShadow: 'none',
} as const

const HOST_BOX_STYLE = { position: 'relative' } as const

export interface RegisterModalProps {
  isOpen: boolean
  onClose: () => void
  /** 기본 헤더 제목 — 주면 헤더(타이틀+닫기)를 렌더하고 aria-labelledby 자동 연결 */
  title?: ReactNode
  /** title 없이 dialog 라벨만 필요할 때 (스크린리더용) */
  ariaLabel?: string
  /** 커스텀 header 사용 시 제목 요소 id 직접 연결 */
  ariaLabelledBy?: string
  /** 박스 width (기본 min(960px, 96vw)) */
  maxWidth?: string
  /** 박스 min-height (기본 560px) */
  minHeight?: string
  /** 지정 시 height: min(값, maxHeight)로 바깥 박스 높이 고정 (탭 전환 등) */
  height?: string
  /** 최대 높이 (기본 90vh) */
  maxHeight?: string
  /**
   * ≤768px에서 화면을 꽉 채운다. 긴 폼은 켜는 편이 낫다 — 기본 박스는 390×844에서
   * 본문 세로가 같은 폼의 페이지 판보다 좁아진다.
   */
  fullBleedOnMobile?: boolean
  /** 오버레이 클릭으로 닫기 (기본 true) */
  closeOnOverlayClick?: boolean
  /** Esc 로 닫기 (기본 true) */
  closeOnEsc?: boolean
  /** body 스크롤 락 (기본 true) */
  lockScroll?: boolean
  /** Tab focus trap (기본 true) */
  trapFocus?: boolean
  /** 열릴 때 자동 초기 포커스 (기본 true) */
  autoFocus?: boolean
  /** 초기 포커스 대상 */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** 기본 헤더의 닫기 버튼 노출 (기본 true) */
  showCloseButton?: boolean
  /** 헤더 제목과 닫기 버튼 사이에 끼울 추가 액션 */
  headerActions?: ReactNode
  /** 기본 헤더 대신 직접 렌더할 헤더 (지정 시 title 무시) */
  header?: ReactNode
  /**
   * 안에서 열리는 다른 등록 모달을 겹창 대신 이 박스 안에 바꿔 그린다(파일 머리 주석).
   * 큰 작업 모달(사건 등록)이 켠다 — 바깥 폼을 잃지 않고 인물·조직 등을 등록하고 돌아온다.
   */
  nestChildRegisterModals?: boolean
  className?: string
  children: ReactNode
}

export function RegisterModal({
  isOpen,
  onClose,
  title,
  ariaLabel,
  ariaLabelledBy,
  maxWidth,
  minHeight,
  height,
  maxHeight,
  fullBleedOnMobile = false,
  closeOnOverlayClick = true,
  closeOnEsc = true,
  lockScroll = true,
  trapFocus = true,
  autoFocus = true,
  initialFocusRef,
  showCloseButton = true,
  headerActions,
  header,
  nestChildRegisterModals = false,
  className,
  children,
}: RegisterModalProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const generatedId = useId()
  const titleId = `register-modal-title-${generatedId}`

  const parentNesting = useContext(RegisterModalNestingContext)
  /** 바깥 등록 모달 안에서 열렸다 — 겹창 대신 바깥 박스 안에 그린다 */
  const isEmbedded = Boolean(parentNesting?.slot)
  /** 안쪽 폼도 자리를 다시 내준다 — 몇 겹이든 한 박스 안에서 쌓이게 */
  const isNestingHost = nestChildRegisterModals || isEmbedded

  const [slotElement, setSlotElement] = useState<HTMLDivElement | null>(null)
  const openChildIdsRef = useRef<Set<string>>(new Set())
  /** 열린 안쪽 폼들이 원하는 크기 — 맨 나중에 연 것을 따른다(Map은 넣은 순서를 지킨다) */
  const childSizesRef = useRef<Map<string, NestedBoxSize>>(new Map())
  const transitionResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * 가림 속성은 렌더 대신 DOM에 바로 단다. 안쪽 폼이 닫힐 때 useModalBehavior가 포커스를
   * 바깥 폼의 단추로 되돌리는데, 상태로 다루면 그 순간 단추가 아직 가려져 있어 포커스가 빠진다.
   */
  const setChildOpen = useCallback((childId: string, open: boolean) => {
    const openIds = openChildIdsRef.current
    if (open) openIds.add(childId)
    else openIds.delete(childId)
    const box = containerRef.current
    if (!box) return
    if (openIds.size > 0) box.setAttribute('data-nested-open', 'true')
    else box.removeAttribute('data-nested-open')
  }, [])
  const setChildSize = useCallback(
    (childId: string, size: NestedBoxSize | null) => {
      // 이 상자도 안쪽 폼이면(몇 겹 중첩) 크기는 맨 바깥 상자가 정한다 — 그대로 위로 넘긴다
      if (isEmbedded && parentNesting) {
        parentNesting.setChildSize(childId, size)
        return
      }
      const sizes = childSizesRef.current
      if (size) sizes.set(childId, size)
      else sizes.delete(childId)
      const box = containerRef.current
      if (!box) return
      if (transitionResetRef.current) clearTimeout(transitionResetRef.current)
      const openSizes = Array.from(sizes.values())
      const latest = openSizes[openSizes.length - 1]
      applyNestedBoxSize(box, latest)
      if (!latest) {
        // 원래 크기로 돌아간 뒤에는 바깥 모달 자체의 크기 전환(단계 이동 등)에 끼어들지 않게 뗀다
        transitionResetRef.current = setTimeout(() => {
          if (childSizesRef.current.size === 0) box.style.transition = ''
        }, 300)
      }
    },
    [isEmbedded, parentNesting],
  )

  useLayoutEffect(
    () => () => {
      if (transitionResetRef.current) clearTimeout(transitionResetRef.current)
    },
    [],
  )

  const backLabel = typeof title === 'string' && title ? title : '이전 화면'
  const nestingValue = useMemo<RegisterModalNestingValue>(
    () => ({ slot: slotElement, backLabel, setChildOpen, setChildSize }),
    [slotElement, backLabel, setChildOpen, setChildSize],
  )

  useLayoutEffect(() => {
    if (!isEmbedded || !isOpen || !parentNesting) return
    parentNesting.setChildOpen(generatedId, true)
    return () => {
      parentNesting.setChildOpen(generatedId, false)
      parentNesting.setChildSize(generatedId, null)
    }
  }, [isEmbedded, isOpen, parentNesting, generatedId])

  // 안쪽 폼으로 열렸을 때, 혼자 떴다면 가졌을 크기를 바깥 상자에 알린다(보기 전환 등으로 바뀌면 다시)
  const embeddedWidth = maxWidth ?? 'min(960px, 96vw)'
  const embeddedHeight = height ? `min(${height}, ${maxHeight ?? '90vh'})` : null
  useLayoutEffect(() => {
    if (!isEmbedded || !isOpen || !parentNesting) return
    parentNesting.setChildSize(generatedId, {
      width: embeddedWidth,
      height: embeddedHeight,
    })
  }, [
    isEmbedded,
    isOpen,
    parentNesting,
    generatedId,
    embeddedWidth,
    embeddedHeight,
  ])

  useModalBehavior({
    isOpen,
    onClose,
    containerRef,
    closeOnEsc,
    // 바깥 모달이 이미 잠갔다
    lockScroll: lockScroll && !isEmbedded,
    trapFocus,
    autoFocus,
    initialFocusRef,
  })

  if (typeof document === 'undefined') return null

  const box = (
    <PersonRegisterModalBox
      ref={containerRef}
      className={className}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title != null ? titleId : ariaLabelledBy}
      aria-label={
        title == null && ariaLabelledBy == null ? ariaLabel : undefined
      }
      tabIndex={-1}
      $maxWidth={maxWidth}
      $minHeight={minHeight}
      $height={height}
      $maxHeight={maxHeight}
      $fullBleedOnMobile={fullBleedOnMobile}
      style={
        isEmbedded
          ? EMBEDDED_BOX_STYLE
          : isNestingHost
            ? HOST_BOX_STYLE
            : undefined
      }
      initial={
        isEmbedded ? { opacity: 0, x: 24 } : { opacity: 0, scale: 0.96, y: 16 }
      }
      animate={
        isEmbedded ? { opacity: 1, x: 0 } : { opacity: 1, scale: 1, y: 0 }
      }
      exit={
        isEmbedded ? { opacity: 0, x: 24 } : { opacity: 0, scale: 0.96, y: 16 }
      }
      transition={{ duration: 0.2 }}
    >
      {header ??
        (title != null && (
          <PersonRegisterModalHeader>
            {isEmbedded && parentNesting ? (
              <RegisterModalNestedHeaderLead>
                <RegisterModalNestedBackBtn
                  type="button"
                  onClick={onClose}
                  aria-label={`${parentNesting.backLabel} 화면으로 돌아가기`}
                  title={`작성하던 ${parentNesting.backLabel} 화면으로 돌아갑니다`}
                >
                  <FiArrowLeft aria-hidden="true" />
                  {parentNesting.backLabel}
                </RegisterModalNestedBackBtn>
                <PersonRegisterModalTitle id={titleId}>
                  {title}
                </PersonRegisterModalTitle>
              </RegisterModalNestedHeaderLead>
            ) : (
              <PersonRegisterModalTitle id={titleId}>
                {title}
              </PersonRegisterModalTitle>
            )}
            {headerActions}
            {showCloseButton && !isEmbedded && (
              <PersonRegisterModalCloseBtn
                type="button"
                onClick={onClose}
                aria-label="닫기"
              >
                <FiX size={20} />
              </PersonRegisterModalCloseBtn>
            )}
          </PersonRegisterModalHeader>
        ))}
      {isNestingHost ? (
        <RegisterModalNestingContext.Provider value={nestingValue}>
          {children}
        </RegisterModalNestingContext.Provider>
      ) : (
        children
      )}
      {isNestingHost && (
        <RegisterModalNestedSlot
          ref={setSlotElement}
          data-register-modal-slot=""
        />
      )}
    </PersonRegisterModalBox>
  )

  if (isEmbedded && parentNesting?.slot) {
    return createPortal(
      <AnimatePresence>{isOpen && box}</AnimatePresence>,
      parentNesting.slot,
    )
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <PersonRegisterModalOverlay
          $fullBleedOnMobile={fullBleedOnMobile}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={
            closeOnOverlayClick
              ? (event) => {
                  if (event.target !== event.currentTarget) return
                  // 안쪽 폼이 떠 있을 때 바깥을 눌러 작성하던 큰 폼이 통째로 닫히지 않게
                  if (openChildIdsRef.current.size > 0) return
                  onClose()
                }
              : undefined
          }
        >
          {box}
        </PersonRegisterModalOverlay>
      )}
    </AnimatePresence>,
    document.body,
  )
}
