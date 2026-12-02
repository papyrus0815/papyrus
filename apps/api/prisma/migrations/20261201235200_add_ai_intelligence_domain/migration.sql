-- CreateTable
CREATE TABLE `ai_audit_log` (
    `id` CHAR(36) NOT NULL,
    `account_id` CHAR(36) NULL,
    `operation` ENUM('DOCUMENT_PARSE', 'DRAFT_EXTRACT', 'RAG_QUERY', 'AGENT_REVIEW', 'TIME_BRIEFING', 'COMMIT_DRAFT', 'VECTOR_SYNC', 'BENCHMARK_EVAL') NOT NULL,
    `route_kind` ENUM('GEMINI_CLOUD', 'LOCAL_CONFIDENTIAL_LLM', 'DETERMINISTIC_GUARD') NOT NULL,
    `model_name` VARCHAR(120) NOT NULL,
    `contains_secret_clause` BOOLEAN NOT NULL DEFAULT false,
    `external_call_blocked` BOOLEAN NOT NULL DEFAULT false,
    `pii_redacted_count` INTEGER NOT NULL DEFAULT 0,
    `pii_categories_json` TEXT NULL,
    `prompt_injection_detected` BOOLEAN NOT NULL DEFAULT false,
    `prompt_sha256` VARCHAR(64) NOT NULL,
    `latency_ms` INTEGER NOT NULL,
    `referenced_entity_ids_json` TEXT NULL,
    `note` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_ai_audit_log_account_created`(`account_id`, `created_at`),
    INDEX `idx_ai_audit_log_op_created`(`operation`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_workflow_telemetry` (
    `id` CHAR(36) NOT NULL,
    `account_id` CHAR(36) NULL,
    `document_title` VARCHAR(300) NOT NULL,
    `document_kind` VARCHAR(40) NOT NULL,
    `document_char_count` INTEGER NOT NULL,
    `parsed_clause_count` INTEGER NOT NULL,
    `extracted_field_count` INTEGER NOT NULL,
    `accepted_field_count` INTEGER NOT NULL,
    `self_correction_retries` INTEGER NOT NULL DEFAULT 0,
    `consistency_warnings_count` INTEGER NOT NULL DEFAULT 0,
    `ai_processing_ms` INTEGER NOT NULL,
    `human_review_ms` INTEGER NOT NULL,
    `estimated_manual_ms` INTEGER NOT NULL,
    `time_saved_ratio` DOUBLE NOT NULL,
    `committed_event_id` CHAR(36) NULL,
    `committed_treaty_id` CHAR(36) NULL,
    `committed_law_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_ai_workflow_telemetry_account`(`account_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_benchmark_run` (
    `id` CHAR(36) NOT NULL,
    `account_id` CHAR(36) NULL,
    `suite_name` VARCHAR(120) NOT NULL,
    `sample_size` INTEGER NOT NULL,
    `v0_recall_at_5` DOUBLE NOT NULL,
    `v1_recall_at_5` DOUBLE NOT NULL,
    `v2_recall_at_5` DOUBLE NOT NULL,
    `v3_recall_at_5` DOUBLE NOT NULL,
    `v0_mrr` DOUBLE NOT NULL,
    `v1_mrr` DOUBLE NOT NULL,
    `v2_mrr` DOUBLE NOT NULL,
    `v3_mrr` DOUBLE NOT NULL,
    `v0_citation_precision` DOUBLE NOT NULL,
    `v3_citation_precision` DOUBLE NOT NULL,
    `schema_pass_rate_initial` DOUBLE NOT NULL,
    `schema_pass_rate_after_retry` DOUBLE NOT NULL,
    `avg_latency_ms` INTEGER NOT NULL,
    `report_json` LONGTEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_ai_benchmark_run_created`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

