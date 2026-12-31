import { Controller, Get, NotFoundException, Res } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { join, resolve } from 'path'
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'fs'
import { AppConfigService } from '../../../libs/shared/config/index'
import { getUploadDirCandidates } from '../../../libs/shared/upload/upload-path.util'
import { Public } from '../../../libs/shared/auth'

export interface MobileReleaseManifest {
  version: string
  versionCode: number
  buildId: string
  builtAtMs: number
  builtAtIso: string
  fileName: string
  sizeBytes: number
  sha256?: string
  /** 달라진 점 — 새 것이 앞 */
  notes?: { at: string; items: string[] }[]
}

function resolveMobileArtifactsDir(): string | null {
  const candidates = [
    resolve(process.cwd(), 'apps/mobile/build-artifacts'),
    resolve(process.cwd(), '../mobile/build-artifacts'),
    resolve(__dirname, '../../../../../../mobile/build-artifacts'),
  ]
  for (const dirPath of candidates) {
    if (existsSync(dirPath)) return dirPath
  }
  return null
}

function readLatestMobileRelease(): {
  apkPath: string
  manifest: MobileReleaseManifest
} | null {
  const artifactsDir = resolveMobileArtifactsDir()
  if (!artifactsDir) return null

  const manifestFile = join(artifactsDir, 'latest-release.json')
  let parsedManifest: Partial<MobileReleaseManifest> | null = null
  if (existsSync(manifestFile)) {
    try {
      parsedManifest = JSON.parse(
        readFileSync(manifestFile, 'utf8'),
      ) as Partial<MobileReleaseManifest>
    } catch {
      parsedManifest = null
    }
  }

  let apkFileName = parsedManifest?.fileName
  if (!apkFileName || !existsSync(join(artifactsDir, apkFileName))) {
    const apkEntries = readdirSync(artifactsDir).filter((entryName) =>
      entryName.endsWith('.apk'),
    )
    apkFileName = apkEntries[0]
  }
  if (!apkFileName) return null

  const apkPath = join(artifactsDir, apkFileName)
  if (!existsSync(apkPath)) return null

  const apkStat = statSync(apkPath)
  const builtAtMs = parsedManifest?.builtAtMs ?? Math.floor(apkStat.mtimeMs)
  const version = parsedManifest?.version ?? '2.0.0'
  const versionCode =
    parsedManifest?.versionCode ??
    Math.max(20000, Math.floor(builtAtMs / 1000) - 1700000000)

  return {
    apkPath,
    manifest: {
      version,
      versionCode,
      buildId: parsedManifest?.buildId ?? `mtime-${builtAtMs}`,
      builtAtMs,
      builtAtIso:
        parsedManifest?.builtAtIso ?? new Date(builtAtMs).toISOString(),
      fileName: apkFileName,
      sizeBytes: apkStat.size,
      sha256: parsedManifest?.sha256,
      notes: parsedManifest?.notes,
    },
  }
}

@ApiTags('root')
@Controller()
export class AppController {
  constructor(private readonly config: AppConfigService) {}

  @Get('uploads/check')
  @ApiOperation({ summary: '업로드 경로 확인 (디버그)' })
  uploadsCheck(): {
    uploadPath: string
    resolvedPath: string
    imagesDirExists: boolean
    sampleFiles: string[]
    cwd: string
  } {
    const configPath = this.config.app.uploadPath
    const candidates = getUploadDirCandidates(configPath)
    const resolvedPath =
      candidates.find((d) => existsSync(d)) ?? candidates[0]
    const imagesDir = join(resolvedPath, 'images')
    const imagesDirExists = existsSync(imagesDir)
    let sampleFiles: string[] = []
    if (imagesDirExists) {
      try {
        const entries = readdirSync(imagesDir, { withFileTypes: true })
        sampleFiles = entries.filter((e) => e.isFile()).map((e) => e.name).slice(0, 10)
        // 하위 디렉터리( countries/2025/02 등) 안의 파일도 샘플로
        for (const e of entries) {
          if (e.isDirectory() && sampleFiles.length < 10) {
            const sub = readdirSync(join(imagesDir, e.name), { withFileTypes: true })
              .filter((f) => f.isFile())
              .slice(0, 2)
              .map((f) => `${e.name}/${f.name}`)
            sampleFiles.push(...sub)
          }
        }
      } catch {
        sampleFiles = []
      }
    }
    return {
      uploadPath: configPath,
      resolvedPath,
      imagesDirExists,
      sampleFiles,
      cwd: process.cwd(),
    }
  }

  @Public()
  @Get('mobile-release/latest')
  @ApiOperation({ summary: '모바일 앱 최신 APK 빌드 메타데이터 조회' })
  getLatestMobileRelease(): MobileReleaseManifest {
    const found = readLatestMobileRelease()
    if (!found) {
      throw new NotFoundException('배포된 모바일 APK 빌드가 없습니다.')
    }
    return found.manifest
  }

  @Public()
  @Get('mobile-release/download')
  @ApiOperation({ summary: '모바일 앱 최신 APK 바이너리 다운로드' })
  downloadLatestMobileApk(@Res() res: Response): void {
    const found = readLatestMobileRelease()
    if (!found) {
      throw new NotFoundException('다운로드할 모바일 APK 파일이 없습니다.')
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive')
    res.setHeader('Content-Length', String(found.manifest.sizeBytes))
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${found.manifest.fileName}"`,
    )
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
    createReadStream(found.apkPath).pipe(res)
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'API 루트 엔드포인트' })
  @ApiResponse({
    status: 200,
    description: 'API 정보',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        version: { type: 'string' },
        description: { type: 'string' },
        endpoints: {
          type: 'object',
          properties: {
            health: { type: 'string' },
            docs: { type: 'string' },
          },
        },
      },
    },
  })
  getRoot(): {
    name: string
    version: string
    description: string
    endpoints: {
      health: string
      docs: string
    }
  } {
    return {
      name: 'Papyrus API',
      version: '2.0.0',
      description: 'Historical database management API with advanced features',
      endpoints: {
        health: '/health',
        docs: '/api-docs',
      },
    }
  }
}
