-- AlterTable
ALTER TABLE `ethnicity` ADD COLUMN `language_family` VARCHAR(200) NULL,
    ADD COLUMN `legacy_note` TEXT NULL;

-- CreateTable
CREATE TABLE `ethnicity_presence` (
    `id` CHAR(36) NOT NULL,
    `ethnicity_id` CHAR(36) NOT NULL,
    `kind` ENUM('ORIGIN', 'HOMELAND', 'MIGRATION', 'SETTLEMENT') NOT NULL,
    `start_year` INTEGER NULL,
    `end_year` INTEGER NULL,
    `region_label` VARCHAR(200) NOT NULL,
    `latitude` DECIMAL(10, 7) NULL,
    `longitude` DECIMAL(10, 7) NULL,
    `radius_km` INTEGER NULL,
    `path` JSON NULL,
    `note` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_ethnicity_presence_ethnicityId`(`ethnicity_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ethnicity_presence` ADD CONSTRAINT `ethnicity_presence_ethnicity_id_fkey` FOREIGN KEY (`ethnicity_id`) REFERENCES `ethnicity`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

