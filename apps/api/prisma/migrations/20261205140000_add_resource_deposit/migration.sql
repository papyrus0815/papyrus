-- CreateTable
CREATE TABLE `resource_deposit` (
    `id` CHAR(36) NOT NULL,
    `country_id` CHAR(36) NOT NULL,
    `historical_country_id` CHAR(36) NULL,
    `parent_id` CHAR(36) NULL,
    `type` ENUM('COALFIELD', 'OILFIELD', 'GASFIELD', 'MINE', 'OTHER') NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `local_name` VARCHAR(150) NULL,
    `region` VARCHAR(150) NULL,
    `latitude` DECIMAL(10, 7) NULL,
    `longitude` DECIMAL(10, 7) NULL,
    `is_offshore` BOOLEAN NOT NULL DEFAULT false,
    `area_sq_km` DECIMAL(15, 2) NULL,
    `status` ENUM('DEVELOPING', 'ACTIVE', 'CLOSED') NULL,
    `discovered_year` INTEGER NULL,
    `production_start_year` INTEGER NULL,
    `production_end_year` INTEGER NULL,
    `reserves` VARCHAR(120) NULL,
    `production` VARCHAR(120) NULL,
    `operator_name` VARCHAR(150) NULL,
    `description` TEXT NULL,
    `attributes` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_resource_deposit_country_type`(`country_id`, `type`),
    INDEX `idx_resource_deposit_historicalCountryId`(`historical_country_id`),
    INDEX `idx_resource_deposit_parentId`(`parent_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `resource_deposit_resource` (
    `deposit_id` CHAR(36) NOT NULL,
    `resource_id` CHAR(36) NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_resource_deposit_resource_resourceId`(`resource_id`),
    PRIMARY KEY (`deposit_id`, `resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `resource_deposit` ADD CONSTRAINT `resource_deposit_country_id_fkey` FOREIGN KEY (`country_id`) REFERENCES `country`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `resource_deposit` ADD CONSTRAINT `resource_deposit_historical_country_id_fkey` FOREIGN KEY (`historical_country_id`) REFERENCES `historical_country`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `resource_deposit` ADD CONSTRAINT `resource_deposit_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `resource_deposit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `resource_deposit_resource` ADD CONSTRAINT `resource_deposit_resource_deposit_id_fkey` FOREIGN KEY (`deposit_id`) REFERENCES `resource_deposit`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `resource_deposit_resource` ADD CONSTRAINT `resource_deposit_resource_resource_id_fkey` FOREIGN KEY (`resource_id`) REFERENCES `ref_resource`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

