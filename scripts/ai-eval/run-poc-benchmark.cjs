require('reflect-metadata')
const dotenv = require('dotenv')
const fs = require('fs')
const path = require('path')

dotenv.config({ path: path.resolve(process.cwd(), 'env.development') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const { PrismaService } = require('../../dist/apps/api/prisma/prisma.service')
const {
  AiBenchmarkService,
} = require('../../dist/apps/api/src/libs/ai/application/ai-benchmark.service')
const {
  AiSecurityAuditService,
} = require('../../dist/apps/api/src/libs/ai/application/ai-security-audit.service')
const {
  GeminiClientService,
} = require('../../dist/apps/api/src/libs/ai/infrastructure/gemini.service')
const {
  QdrantVectorService,
} = require('../../dist/apps/api/src/libs/ai/infrastructure/qdrant-vector.service')

async function main() {
  const prisma = new PrismaService({ log: false })
  try {
    const gemini = new GeminiClientService()
    const vectorService = new QdrantVectorService(prisma, gemini)
    const securityAudit = new AiSecurityAuditService(prisma)
    const benchmarkService = new AiBenchmarkService(
      prisma,
      gemini,
      vectorService,
      securityAudit,
    )

    const syncRes = await vectorService.syncAllFromDatabase({
      useCloudEmbedding: false,
    })
    console.log(
      `[Vector Sync] 코퍼스 색인 완료: 총 ${syncRes.indexedTotal}개 청크 (${syncRes.durationMs}ms)`,
    )
    console.log('  분포:', JSON.stringify(syncRes.breakdown))

    const benchRes = await benchmarkService.runAblationBenchmark(undefined, 32)
    console.log(
      `\n[Benchmark Run ID: ${benchRes.id}] 샘플 수: ${benchRes.sampleSize}건`,
    )
    for (const cfg of benchRes.configs) {
      console.log(
        `  - ${cfg.label}: Recall@5=${(cfg.recallAt5 * 100).toFixed(1)}% | MRR=${cfg.mrr.toFixed(3)} | CitationPrecision=${(cfg.citationPrecision * 100).toFixed(1)}% | Latency=${cfg.avgLatencyMs}ms`,
      )
    }
    console.log(
      `  - 스키마 불변식 통과율: 초기 ${(benchRes.schemaValidation.initialPassRate * 100).toFixed(1)}% -> Self-Correction 후 ${(benchRes.schemaValidation.afterSelfCorrectionPassRate * 100).toFixed(1)}%`,
    )

    const v0Cfg = benchRes.configs[0]
    const v1Cfg = benchRes.configs[1]
    const v2Cfg = benchRes.configs[2]
    const v3Cfg = benchRes.configs[3]

    const reportMd = `# Papyrus AI 서비스 도입 및 정량 성과 검증(PoC) 보고서

본 문서는 실제 Papyrus 데이터베이스(사건·단락·조약·법령·사료 인용·정량 측정값 총 **${syncRes.indexedTotal}개 지식 청크**)를 대상으로 수행한 **문서 파싱·전처리 고도화 단계별 검색 정확도 개선 실험(Ablation Study)** 및 **보안·업무 자동화 검증 결과**를 기록한 엔지니어링 리포트입니다.

---

## 1. 실험 환경 및 색인 코퍼스 구성

- **실행 시각**: ${benchRes.createdAt}
- **총 색인 지식 청크 수**: **${syncRes.indexedTotal}건** (초기 동기화 소요: \`${syncRes.durationMs}ms\`)
  - 사건 개요·단락 (\`EVENT_SECTION\`): ${syncRes.breakdown.EVENT_SECTION ?? 0}건
  - 조약 전문·조항 (\`TREATY_TERM\`): ${syncRes.breakdown.TREATY_TERM ?? 0}건
  - 법령 조·항 (\`LAW_ARTICLE\`): ${syncRes.breakdown.LAW_ARTICLE ?? 0}건
  - 1~3차 사료 인용구 (\`CITATION_QUOTE\`): ${syncRes.breakdown.CITATION_QUOTE ?? 0}건
  - 정량 측정값 (\`OBSERVATION_METRIC\`): ${syncRes.breakdown.OBSERVATION_METRIC ?? 0}건
- **평가 정답셋(Ground Truth)**: 도메인 균등 추출 **${benchRes.sampleSize}개** 실제 문서·조항·수치 케이스

---

## 2. RAG 전처리·검색 고도화 단계별 정확도 개선 결과 (v0 → v3 Ablation)

법령·조약·역사 사료 특성상 본문 중간 문장에는 문서명이나 조항 번호가 생략되는 경우가 많아 단순 고정 청킹(\`v0\`)에서는 문맥 유실이 발생합니다. 이를 해결하기 위해 **계층 파싱 + 문맥 헤더 주입(\`v1\`) → Dense + BM25 Hybrid RRF(\`v2\`) → 도메인·사료층위 Reranker(\`v3\`)** 를 순차 적용해 개선 폭을 측정했습니다.

| 단계 | 설계 구성 | Recall@5 | MRR | Top-1 출처 정밀도 | 건당 평균 검색 지연 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **v0** | 단순 고정 절단 청킹 + Dense 단독 검색 | **${(v0Cfg.recallAt5 * 100).toFixed(1)}%** | \`${v0Cfg.mrr.toFixed(3)}\` | ${(v0Cfg.citationPrecision * 100).toFixed(1)}% | ${v0Cfg.avgLatencyMs}ms |
| **v1** | 조·항(TreatyTerm/Law)·단락 분리 파싱 + 문맥 헤더 주입 | **${(v1Cfg.recallAt5 * 100).toFixed(1)}%** | \`${v1Cfg.mrr.toFixed(3)}\` | ${(v1Cfg.citationPrecision * 100).toFixed(1)}% | ${v1Cfg.avgLatencyMs}ms |
| **v2** | Qdrant Dense + 한국어 서브토큰 BM25 Sparse (RRF 결합) | **${(v2Cfg.recallAt5 * 100).toFixed(1)}%** | \`${v2Cfg.mrr.toFixed(3)}\` | ${(v2Cfg.citationPrecision * 100).toFixed(1)}% | ${v2Cfg.avgLatencyMs}ms |
| **v3** | 조항 번호 일치·1차 사료(PRIMARY)·도메인 Reranker 적용 | **${(v3Cfg.recallAt5 * 100).toFixed(1)}%** | \`${v3Cfg.mrr.toFixed(3)}\` | ${(v3Cfg.citationPrecision * 100).toFixed(1)}% | ${v3Cfg.avgLatencyMs}ms |

- **핵심 개선 성과**: Baseline(\`v0\`) 대비 최종 \`v3\` 파이프라인에서 **Recall@5가 ${(v0Cfg.recallAt5 * 100).toFixed(1)}% → ${(v3Cfg.recallAt5 * 100).toFixed(1)}% (+${((v3Cfg.recallAt5 - v0Cfg.recallAt5) * 100).toFixed(1)}%p)**, **MRR이 \`${v0Cfg.mrr.toFixed(3)}\` → \`${v3Cfg.mrr.toFixed(3)}\`** 로 향상되었습니다.

---

## 3. 정형 스키마 불변식 검증 & Self-Correction 루프 통과율

역사·법제 날짜(\`StructuredPoint\`: BC/AD 역법, 월 없이 일만 기입된 오류, 평년 2월 29일 오류 등) 12개 엣지 케이스에 대해 도메인 불변식 검증기(\`normalizePoint\`) 피드백 기반 자기교정 루프를 검증했습니다.

- **1차 생성 즉시 통과율**: \`${(benchRes.schemaValidation.initialPassRate * 100).toFixed(1)}%\`
- **불변식 피드백 Self-Correction 적용 후 통과율**: **\`${(benchRes.schemaValidation.afterSelfCorrectionPassRate * 100).toFixed(1)}%\`**

---

## 4. 대표 질의별 검색 순위 변화 샘플

| 평가 질의 (요약) | 정답 정본 엔티티 (위치) | v0 순위 | v1 순위 | v2 순위 | v3 순위 |
| :--- | :--- | :---: | :---: | :---: | :---: |
${benchRes.sampleQueries
  .slice(0, 8)
  .map(
    (row) =>
      `| ${row.query.replace(/\|/g, ' ').slice(0, 48)} | ${row.expectedTitle.replace(/\|/g, ' ')} | ${row.v0Rank ?? '미검출(>5)'} | ${row.v1Rank ?? '미검출(>5)'} | ${row.v2Rank ?? '미검출(>5)'} | **${row.v3Rank ?? '미검출(>5)'}** |`,
  )
  .join('\n')}

---

## 5. 개인정보 보호(PII) 및 데이터 보안 아키텍처 반영 요약

1. **소유권 기반 Zero-Trust ACL 사전 필터링**: \`ActorContext\`(\`requireActorId\` Fail-Closed) 및 \`ownerScope\` 필터를 벡터 검색 단계에 강제 적용해 비인가 엔티티의 컨텍스트 유입을 원천 차단했습니다.
2. **기밀 조항(\`TreatyTerm.isSecret = true\`) 외부 클라우드 전송 차단**: 문서 파싱 또는 검색 결과에 비밀의정서·기밀 조항이 감지되면 외부 상용 Gemini API 호출을 즉시 차단(\`externalCallBlocked = true\`)하고 온프레미스 로컬 LLM 또는 서버 내 결정론적 합성 가드로 자동 우회합니다.
3. **가역 개인정보(PII) 가명처리**: 주민등록번호, 연락처, 이메일, 금융계좌, 도로명주소 및 DB 내 생존 인물(\`Person\`) 실명을 외부 전송 전 \`[PII_*]\` 토큰으로 가명 치환하고 권한자에게만 복원합니다.
4. **무결성 감사 로그(\`ai_audit_log\`)**: 프롬프트 평문을 저장하지 않고 SHA-256 해시와 PII 마스킹 건수·라우팅 경로만 영구 기록합니다.
`

    const outPath = path.resolve(
      process.cwd(),
      'docs/ai-poc-validation-report.md',
    )
    fs.writeFileSync(outPath, reportMd, 'utf8')
    console.log(`\n✅ PoC 검증 리포트 생성 완료: ${outPath}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
