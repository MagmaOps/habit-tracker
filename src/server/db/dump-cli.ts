// Usage:
//   npm run db:dump > backup.json                   everything as JSON on stdout
//   npm run db:load < backup.json [-- --replace]    into an empty database, or overwrite with --replace
// Uses DATABASE_URL. In the cluster, run the built file in the app pod with kubectl exec (see README).
import fs from "node:fs";
import { loadConfig } from "../config.js";
import { dump, load, parseDump } from "./dump.js";
import { openDb } from "./index.js";

const [command, ...flags] = process.argv.slice(2);
if (command !== "dump" && command !== "load") {
  console.error("Usage: dump-cli dump > out.json | dump-cli load [--replace] < in.json");
  process.exit(2);
}

// Parse the input before connecting, so a bad file never touches the database.
const input = command === "load" ? parseDump(fs.readFileSync(0, "utf8")) : null;
const db = await openDb(loadConfig().databaseUrl);
try {
  if (input) {
    const r = await load(db, input, { replace: flags.includes("--replace") });
    console.error(`Loaded ${input.entries.length} entries and ${input.notes.length} notes (removed ${r.removedEntries} and ${r.removedNotes}).`);
  } else {
    const d = await dump(db);
    process.stdout.write(JSON.stringify(d) + "\n");
    console.error(`Dumped ${d.entries.length} entries and ${d.notes.length} notes.`);
  }
} finally {
  await db.close();
}
