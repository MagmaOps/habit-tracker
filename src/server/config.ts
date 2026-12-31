export interface Config {
  port: number;
  databaseUrl: string;
  launchDate: string;
}

/** The Postgres from docker-compose.yml, used when DATABASE_URL is not set outside production. */
export const LOCAL_DATABASE_URL = "postgres://habits:habits@localhost:5434/habits";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT must be a positive integer, got "${env.PORT}"`);

  const launchDate = env.LAUNCH_DATE ?? "2026-12-28";
  const parsed = new Date(`${launchDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(launchDate) || Number.isNaN(parsed.getTime())) {
    throw new Error(`LAUNCH_DATE must be YYYY-MM-DD, got "${launchDate}"`);
  }
  if (parsed.getUTCDay() !== 1) throw new Error(`LAUNCH_DATE must be a Monday, got ${launchDate}`);

  const databaseUrl = env.DATABASE_URL ?? (env.NODE_ENV === "production" ? "" : LOCAL_DATABASE_URL);
  if (!databaseUrl) throw new Error("DATABASE_URL must be set in production");

  return { port, databaseUrl, launchDate };
}
