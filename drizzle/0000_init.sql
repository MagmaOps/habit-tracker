CREATE TABLE "entries" (
	"date" text NOT NULL,
	"habit_id" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "entries_date_habit_id_pk" PRIMARY KEY("date","habit_id")
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"date" text PRIMARY KEY NOT NULL,
	"text" text NOT NULL
);
