import { primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** One value per habit per day. Bed time uses the day you woke up after that night. */
export const entries = sqliteTable(
  "entries",
  {
    date: text("date").notNull(),
    habitId: text("habit_id").notNull(),
    value: text("value", { mode: "json" }).notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.habitId] })],
);

export const notes = sqliteTable("notes", {
  date: text("date").primaryKey(),
  text: text("text").notNull(),
});
