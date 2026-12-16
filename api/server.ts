import 'dotenv/config';
import { createApiApp } from '../server/app.ts';
import { initDb } from '../server/db/client.ts';
import { ensurePlatformAdminFromEnv } from '../server/services/adminService.ts';

/*
 * Vercel entry point. There is no long-running `server.ts` in a serverless
 * function, so boot-once work happens here, at module load, before the first
 * request: migrations (advisory-locked against concurrent cold starts) and the
 * platform-admin seed from ADMIN_EMAIL / ADMIN_PASSWORD.
 */
try {
  await initDb();
  await ensurePlatformAdminFromEnv();
} catch (err) {
  // Swallow so the function still starts; getDb() will surface the real error per request.
  console.error('[boot] startup checks failed:', err);
}

export default createApiApp();
