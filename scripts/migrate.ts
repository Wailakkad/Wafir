import 'dotenv/config';
import { closeDb, initDb } from '../server/db/client.ts';

initDb()
  .then(async () => {
    console.log('[migrate] Database is up to date.');
    await closeDb();
    process.exit(0);
  })
  .catch((err) => {
    console.error('[migrate] Failed:', err);
    process.exit(1);
  });
