CREATE TABLE `MortgageCalculations` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`mortgageProfileId` bigint unsigned NOT NULL,
	`monthlyPayment` decimal(15,2) NOT NULL,
	`totalPayment` decimal(15,2) NOT NULL,
	`totalOverpaymentAmount` decimal(15,2) NOT NULL,
	`possibleTaxDeduction` decimal(15,2) NOT NULL,
	`savingsDueMotherCapital` decimal(15,2) NOT NULL,
	`recommendedIncome` decimal(15,2) NOT NULL,
	`paymentSchedule` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `MortgageCalculations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `MortgageProfiles` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`userId` bigint NOT NULL,
	`propertyPrice` decimal(15,2) NOT NULL,
	`propertyType` varchar(50) NOT NULL,
	`downPaymentAmount` decimal(15,2) NOT NULL,
	`matCapitalAmount` decimal(15,2),
	`matCapitalIncluded` boolean NOT NULL,
	`mortgageTermYears` int NOT NULL,
	`interestRate` decimal(7,4) NOT NULL,
	`hash` char(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `MortgageProfiles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `RefreshTokens` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`tokenHash` char(64) NOT NULL,
	`userId` bigint NOT NULL,
	`expiresAt` timestamp NOT NULL,
	CONSTRAINT `RefreshTokens_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `Users` (
	`tgId` bigint NOT NULL,
	`username` varchar(255),
	`firstName` varchar(255),
	`lastName` varchar(255),
	`langCode` varchar(10),
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `Users_tgId` PRIMARY KEY(`tgId`)
);
--> statement-breakpoint
ALTER TABLE `MortgageCalculations` ADD CONSTRAINT `MortgageCalculations_mortgageProfileId_MortgageProfiles_id_fk` FOREIGN KEY (`mortgageProfileId`) REFERENCES `MortgageProfiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `MortgageProfiles` ADD CONSTRAINT `MortgageProfiles_userId_Users_tgId_fk` FOREIGN KEY (`userId`) REFERENCES `Users`(`tgId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `RefreshTokens` ADD CONSTRAINT `RefreshTokens_userId_Users_tgId_fk` FOREIGN KEY (`userId`) REFERENCES `Users`(`tgId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_mortgageCalculations_profileId` ON `MortgageCalculations` (`mortgageProfileId`);--> statement-breakpoint
CREATE INDEX `idx_mortgageProfiles_userId` ON `MortgageProfiles` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_mortgageProfiles_hash` ON `MortgageProfiles` (`hash`);--> statement-breakpoint
CREATE INDEX `idx_refreshTokens_userId` ON `RefreshTokens` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_refreshTokens_tokenHash` ON `RefreshTokens` (`tokenHash`);