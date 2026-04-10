DROP INDEX `idx_mortgageProfiles_hash` ON `MortgageProfiles`;--> statement-breakpoint
ALTER TABLE `MortgageProfiles` ADD CONSTRAINT `idx_mortgageProfiles_hash` UNIQUE(`hash`);