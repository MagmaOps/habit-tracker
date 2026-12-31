import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";

const config = loadConfig();
const db = await openDb(config.databaseUrl);

const app = createApp(db, config);

// In production the built client sits next to the server output.
const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client");
if (fs.existsSync(clientDir)) {
  const root = path.relative(process.cwd(), clientDir);
  app.use("/*", serveStatic({ root }));
  app.get("*", serveStatic({ root, path: "index.html" }));
}

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`habit-tracker listening on :${info.port}`);
});

// Stop taking requests, let the ones in flight finish, then close the pool.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    server.close(() => void db.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
