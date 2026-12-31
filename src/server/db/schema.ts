import { jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/** One value per habit per day. Bed time uses the day you woke up after that night. */
export const entries = pgTable(
  "entries",
  {
    date: text("date").notNull(),
    habitId: text("habit_id").notNull(),
    value: jsonb("value").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.habitId] })],
);

export const notes = pgTable("notes", {
  date: text("date").primaryKey(),
  text: text("text").notNull(),
});
