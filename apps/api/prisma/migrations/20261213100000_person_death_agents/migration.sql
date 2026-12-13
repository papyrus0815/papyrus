-- CreateTable
CREATE TABLE `person_death_agents` (
    `id` CHAR(36) NOT NULL,
    `victim_id` CHAR(36) NOT NULL,
    `agent_person_id` CHAR(36) NULL,
    `agent_organization_id` CHAR(36) NULL,
    `agent_label` VARCHAR(100) NULL,
    `role` ENUM('EXECUTOR', 'MASTERMIND', 'ACCOMPLICE') NOT NULL DEFAULT 'EXECUTOR',
    `event_id` CHAR(36) NULL,
    `note` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_person_death_agent_victim`(`victim_id`, `sort_order`),
    INDEX `idx_person_death_agent_person`(`agent_person_id`),
    INDEX `idx_person_death_agent_org`(`agent_organization_id`),
    INDEX `idx_person_death_agent_event`(`event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `person_death_agents` ADD CONSTRAINT `person_death_agents_victim_id_fkey` FOREIGN KEY (`victim_id`) REFERENCES `person`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `person_death_agents` ADD CONSTRAINT `person_death_agents_agent_person_id_fkey` FOREIGN KEY (`agent_person_id`) REFERENCES `person`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `person_death_agents` ADD CONSTRAINT `person_death_agents_agent_organization_id_fkey` FOREIGN KEY (`agent_organization_id`) REFERENCES `organization`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `person_death_agents` ADD CONSTRAINT `person_death_agents_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

