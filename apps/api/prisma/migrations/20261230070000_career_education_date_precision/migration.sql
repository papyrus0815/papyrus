-- 경력·학력·수상 날짜 정밀도: 'year' | 'month' | 'day'. NULL = 이전 기록(전체 날짜로 취급, 소급 판정 없음)
ALTER TABLE `person_education` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `military_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `business_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `academic_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `religious_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `artist_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `athlete_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `media_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `legal_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `medical_career` ADD COLUMN `start_date_precision` VARCHAR(10) NULL, ADD COLUMN `end_date_precision` VARCHAR(10) NULL;
ALTER TABLE `person_award` ADD COLUMN `award_date_precision` VARCHAR(10) NULL;
