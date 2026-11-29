-- AlterTable: the member asked not to be messaged (see /privacy).
ALTER TABLE `User` ADD COLUMN `doNotMessage` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `doNotMessageAt` DATETIME(3) NULL;

-- CreateTable: keyed hashes of erased members' external ids and emails, so a sync cannot import them again.
CREATE TABLE `ErasedIdentity` (
    `marker` VARCHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`marker`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Data: every phone number in its one stored form ("+201012345678"), so the scanner lookup,
-- the duplicate check on join and the WhatsApp links find it. Repairs what the earlier parser
-- stored ("+2001…", "+01…", "+10…" with ten digits) and numbers staff typed as they are said.
-- Only exact Egyptian-mobile shapes are touched; anything else is left as it is.
UPDATE `User` SET `phone` = CONCAT('+20', SUBSTRING(`phone`, 5)) WHERE `phone` REGEXP '^[+]2001[0125][0-9]{8}$';
UPDATE `User` SET `phone` = CONCAT('+20', SUBSTRING(`phone`, 3)) WHERE `phone` REGEXP '^[+]01[0125][0-9]{8}$';
UPDATE `User` SET `phone` = CONCAT('+20', SUBSTRING(`phone`, 2)) WHERE `phone` REGEXP '^[+]1[0125][0-9]{8}$';
UPDATE `User` SET `phone` = CONCAT('+20', SUBSTRING(REGEXP_REPLACE(`phone`, '[^0-9]', ''), 2))
  WHERE REGEXP_REPLACE(`phone`, '[^0-9]', '') REGEXP '^01[0125][0-9]{8}$';
UPDATE `User` SET `phone` = CONCAT('+20', SUBSTRING(REGEXP_REPLACE(`phone`, '[^0-9]', ''), 4))
  WHERE REGEXP_REPLACE(`phone`, '[^0-9]', '') REGEXP '^2001[0125][0-9]{8}$';
UPDATE `User` SET `phone` = CONCAT('+', REGEXP_REPLACE(`phone`, '[^0-9]', ''))
  WHERE REGEXP_REPLACE(`phone`, '[^0-9]', '') REGEXP '^201[0125][0-9]{8}$'
    AND `phone` <> CONCAT('+', REGEXP_REPLACE(`phone`, '[^0-9]', ''));
