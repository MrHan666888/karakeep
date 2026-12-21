CREATE TABLE `bookmarkNetdisk` (
	`bookmarkId` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`openlistPath` text NOT NULL,
	`storageType` text DEFAULT 'other' NOT NULL,
	`isFolder` integer DEFAULT false NOT NULL,
	`fileSize` integer,
	`mimeType` text,
	`modifiedAt` integer,
	`reason` text,
	`linkStatus` text DEFAULT 'available' NOT NULL,
	`lastCheckedAt` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`bookmarkId`) REFERENCES `bookmarks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookmarkNetdisk_user_path_unique` ON `bookmarkNetdisk` (`userId`,`openlistPath`);--> statement-breakpoint
CREATE INDEX `bookmarkNetdisk_user_storage_idx` ON `bookmarkNetdisk` (`userId`,`storageType`);
