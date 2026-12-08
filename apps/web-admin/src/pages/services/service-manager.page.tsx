import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FaDocker,
  FaDatabase,
  FaServer,
  FaRocket,
  FaPlay,
  FaStop,
  FaSync,
  FaFileAlt,
} from 'react-icons/fa'
import { FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import { Z_INDEX, OVERLAY_STYLES } from '@/shared/styles/z-index'
import { notify } from '@/shared/ui/toast'

interface ServiceStatus {
  docker: {
    isInstalled: boolean
    isRunning: boolean
    containers: {
      mysql: boolean
      nginx: boolean
    }
  }
  api: {
    isRunning: boolean
    port: number
    healthCheckUrl: string
  }
  allReady: boolean
}

declare global {
  interface Window {
    electron: {
      service: {
        getStatus: () => Promise<ServiceStatus>
        startAll: () => Promise<void>
        stopAll: () => Promise<void>
        restart: () => Promise<void>
        startDocker: () => Promise<void>
        stopDocker: () => Promise<void>
        startApi: () => Promise<void>
        stopApi: () => Promise<void>
        getMySQLLogs: (lines: number) => Promise<string>
        getContainerLogs: (
          containerName: string,
          lines: number,
        ) => Promise<string>
        getApiLogs: (lines: number) => Promise<string>
      }
    }
  }
}

function ServiceManagerPageContent() {
  const [status, setStatus] = useState<ServiceStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [selectedLog, setSelectedLog] = useState<string | null>(null)
  const [logContent, setLogContent] = useState('')

  const fetchStatus = async () => {
    try {
      const newStatus = await window.electron.service.getStatus()
      setStatus(newStatus)
    } catch {
      notify.error('서비스 상태 조회 실패')
    }
  }

  useEffect(() => {
    fetchStatus()
    const interval = setInterval(() => {
      fetchStatus()
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  const handleStartAll = async () => {
    setLoading(true)
    notify.info('모든 서비스를 시작하는 중...')
    try {
      await window.electron.service.startAll()
      await fetchStatus()
      notify.success('모든 서비스가 시작되었습니다.')
    } catch {
      notify.error('서비스 시작에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleStopAll = async () => {
    setLoading(true)
    notify.info('모든 서비스를 중지하는 중...')
    try {
      await window.electron.service.stopAll()
      await fetchStatus()
      notify.success('모든 서비스가 중지되었습니다.')
    } catch {
      notify.error('서비스 중지에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleRestart = async () => {
    setLoading(true)
    notify.info('서비스를 재시작하는 중...')
    try {
      await window.electron.service.restart()
      await fetchStatus()
      notify.success('서비스가 재시작되었습니다.')
    } catch {
      notify.error('서비스 재시작에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleStartDocker = async () => {
    setLoading(true)
    notify.info('Docker 컨테이너를 시작하는 중...')
    try {
      await window.electron.service.startDocker()
      await fetchStatus()
      notify.success('Docker 컨테이너가 시작되었습니다.')
    } catch {
      notify.error('Docker 시작에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleStopDocker = async () => {
    setLoading(true)
    notify.info('Docker 컨테이너를 중지하는 중...')
    try {
      await window.electron.service.stopDocker()
      await fetchStatus()
      notify.success('Docker 컨테이너가 중지되었습니다.')
    } catch {
      notify.error('Docker 중지에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleStartApi = async () => {
    setLoading(true)
    notify.info('API 서버를 시작하는 중...')
    try {
      await window.electron.service.startApi()
      await fetchStatus()
      notify.success('API 서버가 시작되었습니다.')
    } catch {
      notify.error('API 시작에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleStopApi = async () => {
    setLoading(true)
    notify.info('API 서버를 중지하는 중...')
    try {
      await window.electron.service.stopApi()
      await fetchStatus()
      notify.success('API 서버가 중지되었습니다.')
    } catch {
      notify.error('API 중지에 실패했습니다')
    } finally {
      setLoading(false)
    }
  }

  const handleViewLog = async (service: string) => {
    setSelectedLog(service)
    setLogContent('로그를 불러오는 중...')

    try {
      let logs = ''
      if (service === 'mysql') {
        logs = await window.electron.service.getMySQLLogs(100)
      } else if (service === 'nginx') {
        logs = await window.electron.service.getContainerLogs(
          'papyrus-nginx',
          100,
        )
      } else if (service === 'api') {
        logs = await window.electron.service.getApiLogs(100)
      }
      setLogContent(logs || '로그가 없습니다.')
    } catch (error: any) {
      setLogContent(`로그 조회 실패: ${error.message}`)
    }
  }

  if (!status) {
    return (
      <Container>
        <TopBar>
          <Title>
            <FaRocket size={14} /> Papyrus 서비스 관리
          </Title>
        </TopBar>
        <LoadingSpinner>
          <FaSync className="spin" />
          <p>서비스 상태를 확인하는 중...</p>
        </LoadingSpinner>
      </Container>
    )
  }

  return (
    <Container>
      <TopBar>
        <TitleGroup>
          <Title>
            <FaRocket size={14} /> Papyrus 서비스 관리
          </Title>
          <StatusBadge $isReady={status.allReady}>
            <StatusDot $on={status.allReady} />
            {status.allReady ? '모든 서비스 정상' : '일부 서비스 중지됨'}
          </StatusBadge>
        </TitleGroup>

        <GlobalControls>
          <ControlButton
            type="button"
            $primary
            onClick={handleStartAll}
            disabled={loading || status.allReady}
          >
            <FaPlay size={11} /> 모두 시작
          </ControlButton>
          <ControlButton
            type="button"
            onClick={handleStopAll}
            disabled={loading || !status.api.isRunning}
          >
            <FaStop size={11} /> 모두 중지
          </ControlButton>
          <ControlButton
            type="button"
            onClick={handleRestart}
            disabled={loading || !status.allReady}
          >
            <FaSync size={11} /> 모두 재시작
          </ControlButton>
        </GlobalControls>
      </TopBar>

      <Content>
        <ServicesGrid>
          {/* Docker Desktop */}
          <ServiceCard>
            <ServiceHeader>
              <ServiceIcon>
                <FaDocker size={20} />
              </ServiceIcon>
              <div>
                <ServiceName>Docker Desktop</ServiceName>
                <ServiceDescription>컨테이너 런타임</ServiceDescription>
              </div>
              <ServiceStatusTag $isRunning={status.docker.isRunning}>
                {status.docker.isRunning ? '실행 중' : '중지됨'}
              </ServiceStatusTag>
            </ServiceHeader>
            <ServiceActions>
              {!status.docker.isInstalled ? (
                <InfoText>Docker가 설치되지 않았습니다</InfoText>
              ) : (
                <MutedNote>호스트 데몬 상태 자동 감지</MutedNote>
              )}
            </ServiceActions>
          </ServiceCard>

          {/* MySQL */}
          <ServiceCard>
            <ServiceHeader>
              <ServiceIcon>
                <FaDatabase size={18} />
              </ServiceIcon>
              <div>
                <ServiceName>MySQL Database</ServiceName>
                <ServiceDescription>데이터베이스 서버</ServiceDescription>
              </div>
              <ServiceStatusTag $isRunning={status.docker.containers.mysql}>
                {status.docker.containers.mysql ? '실행 중' : '중지됨'}
              </ServiceStatusTag>
            </ServiceHeader>
            <ServiceActions>
              <ActionButton
                type="button"
                onClick={handleStartDocker}
                disabled={loading || status.docker.containers.mysql}
              >
                <FaPlay size={10} /> 시작
              </ActionButton>
              <ActionButton
                type="button"
                onClick={handleStopDocker}
                disabled={loading || !status.docker.containers.mysql}
              >
                <FaStop size={10} /> 중지
              </ActionButton>
              <ActionButton type="button" onClick={() => handleViewLog('mysql')}>
                <FaFileAlt size={11} /> 로그
              </ActionButton>
            </ServiceActions>
          </ServiceCard>

          {/* Nginx */}
          <ServiceCard>
            <ServiceHeader>
              <ServiceIcon>
                <FaServer size={18} />
              </ServiceIcon>
              <div>
                <ServiceName>Nginx Server</ServiceName>
                <ServiceDescription>웹 서버</ServiceDescription>
              </div>
              <ServiceStatusTag $isRunning={status.docker.containers.nginx}>
                {status.docker.containers.nginx ? '실행 중' : '중지됨'}
              </ServiceStatusTag>
            </ServiceHeader>
            <ServiceActions>
              <ActionButton
                type="button"
                onClick={handleStartDocker}
                disabled={loading || status.docker.containers.nginx}
              >
                <FaPlay size={10} /> 시작
              </ActionButton>
              <ActionButton
                type="button"
                onClick={handleStopDocker}
                disabled={loading || !status.docker.containers.nginx}
              >
                <FaStop size={10} /> 중지
              </ActionButton>
              <ActionButton type="button" onClick={() => handleViewLog('nginx')}>
                <FaFileAlt size={11} /> 로그
              </ActionButton>
            </ServiceActions>
          </ServiceCard>

          {/* API Server */}
          <ServiceCard>
            <ServiceHeader>
              <ServiceIcon>
                <FaRocket size={18} />
              </ServiceIcon>
              <div>
                <ServiceName>Papyrus API</ServiceName>
                <ServiceDescription>
                  NestJS API (포트: {status.api.port})
                </ServiceDescription>
              </div>
              <ServiceStatusTag $isRunning={status.api.isRunning}>
                {status.api.isRunning ? '실행 중' : '중지됨'}
              </ServiceStatusTag>
            </ServiceHeader>
            <ServiceActions>
              <ActionButton
                type="button"
                onClick={handleStartApi}
                disabled={loading || status.api.isRunning}
              >
                <FaPlay size={10} /> 시작
              </ActionButton>
              <ActionButton
                type="button"
                onClick={handleStopApi}
                disabled={loading || !status.api.isRunning}
              >
                <FaStop size={10} /> 중지
              </ActionButton>
              <ActionButton type="button" onClick={() => handleViewLog('api')}>
                <FaFileAlt size={11} /> 로그
              </ActionButton>
            </ServiceActions>
          </ServiceCard>
        </ServicesGrid>
      </Content>

      {/* 로그 뷰어 모달 */}
      <AnimatePresence>
        {selectedLog && (
          <LogModal
            as={motion.div}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedLog(null)}
          >
            <LogContent
              as={motion.div}
              initial={{ scale: 0.96, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
            >
              <LogHeader>
                <LogTitle>
                  <FaFileAlt size={13} /> {selectedLog.toUpperCase()} 로그
                </LogTitle>
                <CloseButton
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  aria-label="로그 닫기"
                >
                  <FiX size={16} />
                </CloseButton>
              </LogHeader>
              <LogBody>{logContent}</LogBody>
            </LogContent>
          </LogModal>
        )}
      </AnimatePresence>
    </Container>
  )
}

export function ServiceManagerPage() {
  return <ServiceManagerPageContent />
}

const Container = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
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
  flex-wrap: wrap;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const Title = styled.h1`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  margin: 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const StatusBadge = styled.div<{ $isReady: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  font-weight: 600;
  font-size: 11.5px;
  border: 1px solid
    ${({ $isReady, theme }) =>
      $isReady
        ? theme.mode === 'dark'
          ? 'rgba(16, 185, 129, 0.32)'
          : 'rgba(5, 150, 105, 0.28)'
        : theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.32)'
          : 'rgba(217, 119, 6, 0.28)'};
  background: ${({ $isReady, theme }) =>
    $isReady
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.12)'
        : 'rgba(209, 250, 229, 0.7)'
      : theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.12)'
        : 'rgba(254, 243, 199, 0.7)'};
  color: ${({ $isReady, theme }) =>
    $isReady
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : theme.mode === 'dark'
        ? '#fbbf24'
        : '#b45309'};
`

const StatusDot = styled.span<{ $on: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $on }) => ($on ? '#10b981' : '#f59e0b')};
`

const GlobalControls = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const ControlButton = styled.button<{ $primary?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, opacity 0.15s;

  ${({ theme, $primary }) =>
    $primary
      ? css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          &:hover:not(:disabled) {
            opacity: 0.88;
          }
        `
      : css`
          background: transparent;
          color: ${theme.mode === 'dark' ? '#d4d4d4' : '#262626'};
          border: 1px solid ${theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
          &:hover:not(:disabled) {
            background: ${theme.mode === 'dark' ? '#242424' : '#f5f5f5'};
          }
        `}

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const Content = styled.div`
  padding: 20px;
`

const LoadingSpinner = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 96px 24px;
  gap: 12px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};

  .spin {
    animation: spin 1.6s linear infinite;
    font-size: 24px;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
`

const ServicesGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 12px;
`

const ServiceCard = styled.div`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  border-radius: 6px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#3d3d3d' : '#cfcfcf'};
  }
`

const ServiceHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`

const ServiceIcon = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#303030' : '#e5e5e5')};
`

const ServiceName = styled.h3`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ServiceDescription = styled.p`
  ${DIGIT_DISPLAY}
  margin: 2px 0 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ServiceStatusTag = styled.div<{ $isRunning: boolean }>`
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ $isRunning, theme }) =>
    $isRunning
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : theme.colors.text.tertiary};
  background: ${({ $isRunning, theme }) =>
    $isRunning
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.12)'
        : 'rgba(209, 250, 229, 0.7)'
      : theme.mode === 'dark'
        ? '#262626'
        : '#efefef'};
`

const ServiceActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
`

const ActionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;

  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#f4f4f4')};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

const InfoText = styled.p`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
  font-size: 12px;
  margin: 0;
`

const MutedNote = styled.p`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;
  margin: 0;
`

const LogModal = styled.div`
  position: fixed;
  inset: 0;
  background: ${OVERLAY_STYLES.BACKGROUND};
  backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  padding: 24px;
`

const LogContent = styled.div`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  border-radius: 8px;
  width: 100%;
  max-width: 820px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.36);
`

const LogHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 44px;
  padding: 8px 16px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
`

const LogTitle = styled.h2`
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CloseButton = styled.button`
  background: transparent;
  border: 1px solid transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f2f2f2')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const LogBody = styled.pre`
  flex: 1;
  overflow: auto;
  padding: 16px;
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#fafafa')};
`
