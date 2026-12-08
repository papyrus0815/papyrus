/**
 * 대륙 관리 페이지 (`/continents`)
 *
 * - AI Studio 플랫 모노크롬 규격: 42px 스티키 워크스페이스 상단바 + 플러시 1px 헤어라인 원장 테이블
 * - 대륙 목록 조회, 등록/수정/삭제, 대륙별 국가 통계 집계
 * - 좌측 ContinentListSidebar(`?continentId=`) 선택 행 하이라이트 연동
 */

import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FiAlertCircle,
  FiEdit2,
  FiGlobe,
  FiList,
  FiPlus,
  FiTrash2,
  FiX,
} from 'react-icons/fi'
import { useSearchParams } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import { ActionMenu } from '@/shared/ui/action-menu/action-menu'
import { Z_INDEX, OVERLAY_STYLES } from '@/shared/styles/z-index'
import { useContinentPage } from './use-continent-page.hook'
import { ContinentForm } from './components/continent-form'

export default function ContinentsPage() {
  const [searchParams] = useSearchParams()
  const activeContinentId = searchParams.get('continentId')

  const {
    continents,
    continentStats,
    isLoading,
    isError,
    error,
    showSidebar,
    editingContinent,
    isMobileListOpen,
    setIsMobileListOpen,
    deleteMutation,
    handleDelete,
    handleEdit,
    handleCreate,
    handleUpdate,
    handleCloseSidebar,
    handleOpenCreate,
  } = useContinentPage()

  if (isLoading) {
    return (
      <Wrap>
        <TopBar>
          <TitleGroup>
            <FiGlobe size={15} />
            <Title>대륙 관리</Title>
          </TitleGroup>
        </TopBar>
        <LoadingMessage>대륙 데이터를 불러오는 중...</LoadingMessage>
      </Wrap>
    )
  }

  if (isError) {
    return (
      <Wrap>
        <TopBar>
          <TitleGroup>
            <FiGlobe size={15} />
            <Title>대륙 관리</Title>
          </TitleGroup>
        </TopBar>
        <ErrorState>
          <ErrorIconWrap>
            <FiAlertCircle size={24} />
          </ErrorIconWrap>
          <ErrorTitle>데이터를 불러올 수 없습니다</ErrorTitle>
          <ErrorDesc>
            {error?.message || '알 수 없는 오류가 발생했습니다'}
          </ErrorDesc>
          <PrimaryButton type="button" onClick={() => window.location.reload()}>
            다시 시도
          </PrimaryButton>
        </ErrorState>
      </Wrap>
    )
  }

  const hasData = continents && continents.length > 0

  return (
    <>
      {/* 모바일 목록 드로어 */}
      <AnimatePresence>
        {isMobileListOpen && (
          <>
            <MobileListOverlay
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileListOpen(false)}
            />
            <MobileListPane
              as={motion.div}
              initial={{ opacity: 0, y: '100%' }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            >
              <MobileListHeader>
                <MobileListTitle>대륙 목록</MobileListTitle>
                <MobileListClose
                  type="button"
                  onClick={() => setIsMobileListOpen(false)}
                  aria-label="대륙 목록 닫기"
                >
                  <FiX size={16} />
                </MobileListClose>
              </MobileListHeader>
              {hasData ? (
                <MobileListContent>
                  {continents.map((continent, index) => {
                    const stats = continentStats[continent.id]
                    return (
                      <MobileListItem
                        key={continent.id}
                        onClick={() => setIsMobileListOpen(false)}
                      >
                        <MobileListItemHeader>
                          <MobileListItemIndex>{index + 1}</MobileListItemIndex>
                          <MobileListItemName>
                            {continent.name}
                          </MobileListItemName>
                          {continent.isoCode && (
                            <IsoBadge>{continent.isoCode}</IsoBadge>
                          )}
                        </MobileListItemHeader>
                        <MobileListItemBody>
                          <MobileListItemInfo>
                            <span>영문</span> {continent.enName || '—'}
                          </MobileListItemInfo>
                          <MobileListItemInfo>
                            <span>면적</span>{' '}
                            {stats?.realArea
                              ? `${stats.realArea.toLocaleString()} km²`
                              : continent.areaSqKm
                                ? `${Number(continent.areaSqKm).toLocaleString()} km²`
                                : '—'}
                          </MobileListItemInfo>
                          <MobileListItemInfo>
                            <span>인구</span>{' '}
                            {stats?.realPopulation
                              ? stats.realPopulation.toLocaleString()
                              : continent.population
                                ? Number(continent.population).toLocaleString()
                                : '—'}
                          </MobileListItemInfo>
                          <MobileListItemInfo>
                            <span>국가</span>{' '}
                            {stats?.realCountryCount !== undefined
                              ? stats.realCountryCount
                              : continent.countryCount || 0}
                            개
                          </MobileListItemInfo>
                        </MobileListItemBody>
                        <MobileListItemActions>
                          <MobileListActionButton
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEdit(continent)
                              setIsMobileListOpen(false)
                            }}
                          >
                            <FiEdit2 size={13} /> 수정
                          </MobileListActionButton>
                          <MobileListActionButton
                            type="button"
                            $variant="danger"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDelete(continent.id, continent.name)
                              setIsMobileListOpen(false)
                            }}
                            disabled={deleteMutation.isPending}
                          >
                            <FiTrash2 size={13} /> 삭제
                          </MobileListActionButton>
                        </MobileListItemActions>
                      </MobileListItem>
                    )
                  })}
                </MobileListContent>
              ) : (
                <MobileEmptyState>
                  <EmptyTitle>등록된 대륙이 없습니다</EmptyTitle>
                  <EmptyDesc>
                    새 대륙을 등록하여 소속 국가 통계를 관리하세요.
                  </EmptyDesc>
                </MobileEmptyState>
              )}
            </MobileListPane>
          </>
        )}
      </AnimatePresence>

      <Wrap>
        <TopBar>
          <TitleGroup>
            <FiGlobe size={15} />
            <Title>대륙 관리</Title>
            <CountBadge>{continents?.length || 0}</CountBadge>
          </TitleGroup>
          <TopBarActions>
            <MobileListTrigger
              type="button"
              onClick={() => setIsMobileListOpen(true)}
            >
              <FiList size={14} /> 목록 보기
            </MobileListTrigger>
            <PrimaryButton type="button" onClick={handleOpenCreate}>
              <FiPlus size={14} /> 새 대륙 등록
            </PrimaryButton>
          </TopBarActions>
        </TopBar>

        <SubBar>
          대륙 마스터 데이터와 소속 현대 국가 기반 실시간 집계(면적 · 인구 · 국가 수)를 대조·관리합니다.
        </SubBar>

        {hasData ? (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th style={{ width: '52px', textAlign: 'center' }}>No</Th>
                  <Th>대륙명</Th>
                  <Th>영문명</Th>
                  <Th style={{ width: '96px' }}>ISO 코드</Th>
                  <Th style={{ textAlign: 'right' }}>면적 (km²)</Th>
                  <Th style={{ textAlign: 'right' }}>인구</Th>
                  <Th style={{ textAlign: 'right', width: '110px' }}>국가 수</Th>
                  <Th style={{ width: '72px', textAlign: 'center' }}>작업</Th>
                </tr>
              </thead>
              <tbody>
                {continents.map((continent, index) => {
                  const stats = continentStats[continent.id]
                  const isSelected = activeContinentId === continent.id
                  return (
                    <Tr
                      key={continent.id}
                      data-entity-id={continent.id}
                      $selected={isSelected}
                    >
                      <NumericTd style={{ textAlign: 'center' }}>
                        <IndexText>{index + 1}</IndexText>
                      </NumericTd>
                      <Td>
                        <ContinentName>{continent.name}</ContinentName>
                      </Td>
                      <MutedTd>{continent.enName || '—'}</MutedTd>
                      <Td>
                        {continent.isoCode ? (
                          <IsoBadge>{continent.isoCode}</IsoBadge>
                        ) : (
                          <MutedSpan>—</MutedSpan>
                        )}
                      </Td>
                      <NumericTd>
                        <DataCell $alignRight>
                          {stats?.realArea ? (
                            <>
                              <RealValue>
                                {stats.realArea.toLocaleString()}
                              </RealValue>
                              {continent.areaSqKm &&
                                Number(continent.areaSqKm) !==
                                  stats.realArea && (
                                  <DbValue
                                    title={`DB 저장값: ${Number(continent.areaSqKm).toLocaleString()}`}
                                  >
                                    DB {Number(continent.areaSqKm).toLocaleString()}
                                  </DbValue>
                                )}
                            </>
                          ) : continent.areaSqKm ? (
                            <RealValue>
                              {Number(continent.areaSqKm).toLocaleString()}
                            </RealValue>
                          ) : (
                            <MutedSpan>—</MutedSpan>
                          )}
                        </DataCell>
                      </NumericTd>
                      <NumericTd>
                        <DataCell $alignRight>
                          {stats?.realPopulation ? (
                            <>
                              <RealValue>
                                {stats.realPopulation.toLocaleString()}
                              </RealValue>
                              {continent.population &&
                                Number(continent.population) !==
                                  stats.realPopulation && (
                                  <DbValue
                                    title={`DB 저장값: ${Number(continent.population).toLocaleString()}`}
                                  >
                                    DB {Number(continent.population).toLocaleString()}
                                  </DbValue>
                                )}
                            </>
                          ) : continent.population ? (
                            <RealValue>
                              {Number(continent.population).toLocaleString()}
                            </RealValue>
                          ) : (
                            <MutedSpan>—</MutedSpan>
                          )}
                        </DataCell>
                      </NumericTd>
                      <NumericTd>
                        <DataCell $alignRight>
                          {stats?.realCountryCount !== undefined ? (
                            <>
                              <RealValue>{stats.realCountryCount}</RealValue>
                              {continent.countryCount &&
                                continent.countryCount !==
                                  stats.realCountryCount && (
                                  <DbValue
                                    title={`DB 저장값: ${continent.countryCount}`}
                                  >
                                    DB {continent.countryCount}
                                  </DbValue>
                                )}
                            </>
                          ) : (
                            <RealValue>{continent.countryCount || 0}</RealValue>
                          )}
                        </DataCell>
                      </NumericTd>
                      <Td style={{ textAlign: 'center' }}>
                        <ActionMenu
                          items={[
                            {
                              id: 'edit',
                              label: '수정',
                              onClick: () => handleEdit(continent),
                            },
                            {
                              id: 'delete',
                              label: '삭제',
                              onClick: () =>
                                handleDelete(continent.id, continent.name),
                              variant: 'danger',
                              disabled: deleteMutation.isPending,
                            },
                          ]}
                        />
                      </Td>
                    </Tr>
                  )
                })}
              </tbody>
            </Table>
          </TableWrap>
        ) : (
          <EmptyState>
            <EmptyTitle>등록된 대륙이 없습니다</EmptyTitle>
            <EmptyDesc>새로운 대륙을 등록하여 데이터를 관리하세요.</EmptyDesc>
            <PrimaryButton type="button" onClick={handleOpenCreate}>
              <FiPlus size={14} /> 첫 대륙 등록하기
            </PrimaryButton>
          </EmptyState>
        )}
      </Wrap>

      <ContinentForm
        isOpen={showSidebar}
        initialData={editingContinent || undefined}
        onSubmit={editingContinent ? handleUpdate : handleCreate}
        onCancel={handleCloseSidebar}
      />
    </>
  )
}

const Wrap = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  min-height: 42px;
  padding: 6px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Title = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const CountBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const TopBarActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const MobileListTrigger = styled.button`
  display: none;

  @media (max-width: 1024px) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 11px;
    font-size: 12.5px;
    font-weight: 600;
    border-radius: 6px;
    cursor: pointer;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#262626')};
    background: transparent;
    border: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  }
`

const PrimaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  transition: opacity 0.15s;

  &:hover {
    opacity: 0.88;
  }
`

const SubBar = styled.div`
  padding: 8px 20px;
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const LoadingMessage = styled.div`
  text-align: center;
  padding: 72px 24px;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const ErrorState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 96px 24px;
  text-align: center;
`

const ErrorIconWrap = styled.div`
  margin-bottom: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const ErrorTitle = styled.h3`
  margin: 0 0 6px 0;
  font-size: 15px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const ErrorDesc = styled.p`
  margin: 0 0 20px 0;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  max-width: 400px;
  line-height: 1.5;
`

const TableWrap = styled.div`
  width: 100%;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-radius: 0;
  overflow-x: auto;
  overflow-y: hidden;
`

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
`

const Th = styled.th`
  padding: 9px 16px;
  text-align: left;
  white-space: nowrap;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  letter-spacing: 0.01em;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fafafa')};
`

const Tr = styled.tr<{ $selected?: boolean }>`
  transition: background 0.12s;
  ${({ theme, $selected }) =>
    $selected
      ? css`
          background: ${theme.mode === 'dark' ? '#242424' : '#f3f3f3'};
          box-shadow: inset 2px 0 0
            ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        `
      : css`
          &:hover {
            background: ${theme.mode === 'dark' ? '#1e1e1e' : '#fafafa'};
          }
        `}
`

const Td = styled.td`
  padding: 11px 16px;
  font-size: 13.5px;
  white-space: nowrap;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
`

const MutedTd = styled(Td)`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const NumericTd = styled(Td)`
  ${DIGIT_DISPLAY}
  text-align: right;
`

const IndexText = styled.span`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#8a8a8a' : '#737373')};
  font-size: 12.5px;
`

const MutedSpan = styled.span`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6e6e6e' : '#a3a3a3')};
`

const IsoBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#262626')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const ContinentName = styled.div`
  font-weight: 600;
`

const DataCell = styled.div<{ $alignRight?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: ${({ $alignRight }) => ($alignRight ? 'flex-end' : 'flex-start')};
`

const RealValue = styled.div`
  font-weight: 500;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
`

const DbValue = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#8a8a8a' : '#737373')};
  cursor: help;
`

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 96px 24px;
  text-align: center;
`

const EmptyTitle = styled.h3`
  margin: 0 0 6px 0;
  font-size: 15px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const EmptyDesc = styled.p`
  margin: 0 0 20px 0;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  max-width: 320px;
  line-height: 1.5;
`

// Mobile List Styles
const MobileListOverlay = styled(motion.div)`
  display: none;

  @media (max-width: 1024px) {
    display: block;
    position: fixed;
    inset: 0;
    background: ${OVERLAY_STYLES.BACKGROUND};
    z-index: ${Z_INDEX.MODAL_OVERLAY};
    backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  }
`

const MobileListPane = styled.div`
  display: none;

  @media (max-width: 1024px) {
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 42px;
    left: 0;
    right: 0;
    bottom: 0;
    background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
    border-top: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
    border-radius: 0;
    z-index: 1004;
    overflow: hidden;
  }
`

const MobileListHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 8px 16px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  flex-shrink: 0;
`

const MobileListTitle = styled.h2`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const MobileListClose = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  cursor: pointer;
  border-radius: 6px;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f2f2f2')};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  }
`

const MobileListContent = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const MobileListItem = styled.div`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#e5e5e5')};
  border-radius: 6px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const MobileListItemHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#ececec')};
`

const MobileListItemIndex = styled.div`
  ${DIGIT_DISPLAY}
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 700;
  flex-shrink: 0;
`

const MobileListItemName = styled.div`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  flex: 1;
`

const MobileListItemBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const MobileListItemInfo = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#404040')};
  display: flex;
  gap: 8px;

  span {
    font-weight: 600;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
    min-width: 40px;
  }
`

const MobileListItemActions = styled.div`
  display: flex;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#ececec')};
`

const MobileListActionButton = styled.button<{ $variant?: 'danger' }>`
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid
    ${(props) =>
      props.$variant === 'danger'
        ? props.theme.mode === 'dark'
          ? 'rgba(248, 113, 113, 0.3)'
          : '#fecaca'
        : props.theme.mode === 'dark'
          ? '#2c2c2c'
          : '#e5e5e5'};
  background: ${(props) =>
    props.$variant === 'danger'
      ? props.theme.mode === 'dark'
        ? 'rgba(248, 113, 113, 0.08)'
        : '#fef2f2'
      : 'transparent'};
  color: ${(props) =>
    props.$variant === 'danger'
      ? props.theme.mode === 'dark'
        ? '#f87171'
        : '#b91c1c'
      : props.theme.mode === 'dark'
        ? '#e8e8e8'
        : '#171717'};

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const MobileEmptyState = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
`
