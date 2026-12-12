-- AlterTable
ALTER TABLE `place` ADD COLUMN `boundary` JSON NULL,
    ADD COLUMN `boundary_note` VARCHAR(300) NULL;

-- CreateTable
CREATE TABLE `region_holding` (
    `id` CHAR(36) NOT NULL,
    `place_id` CHAR(36) NOT NULL,
    `historical_country_id` CHAR(36) NOT NULL,
    `kind` ENUM('DIRECT', 'SUZERAIN', 'OCCUPIED', 'CONTESTED') NOT NULL DEFAULT 'DIRECT',
    `start_year` INTEGER NOT NULL,
    `end_year` INTEGER NULL,
    `event_id` CHAR(36) NULL,
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_region_holding_place`(`place_id`, `start_year`),
    INDEX `idx_region_holding_country`(`historical_country_id`),
    INDEX `idx_region_holding_event`(`event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `region_holding` ADD CONSTRAINT `region_holding_place_id_fkey` FOREIGN KEY (`place_id`) REFERENCES `place`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `region_holding` ADD CONSTRAINT `region_holding_historical_country_id_fkey` FOREIGN KEY (`historical_country_id`) REFERENCES `historical_country`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `region_holding` ADD CONSTRAINT `region_holding_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `event`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

