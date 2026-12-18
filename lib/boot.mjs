// Runs before anything else is imported: reads .env and pins the clock to the
// gym's time zone, so hours, "today" and streaks are right on any host (Vercel runs in UTC).
import { loadEnvFile } from "./env.mjs";

loadEnvFile();
process.env.TZ = process.env.APP_TIMEZONE || "Asia/Kolkata";
