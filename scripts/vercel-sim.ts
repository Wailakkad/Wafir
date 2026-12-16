/**
 * Simulates the Vercel deployment locally: boots api/server.ts (the exact
 * function entry, including its module-level boot sequence) on a random port
 * and exercises the routes the SPA depends on.
 *
 *   npm run simulate:vercel
 */
import 'dotenv/config';
import http from 'http';
import app from '../api/server.ts';

const server = await new Promise<http.Server>((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const address = server.address();
if (address === null || typeof address === 'string') {
  throw new Error('Could not determine the ephemeral port.');
}
const base = `http://127.0.0.1:${address.port}`;

async function check(
  name: string,
  method: string,
  path: string,
  body: unknown,
  expected: number | number[],
): Promise<void> {
  const res = await fetch(base + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json', 'X-Requested-With': 'TijaraDesk' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const ok = Array.isArray(expected) ? expected.includes(res.status) : res.status === expected;
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} -> ${res.status} (expected ${expected})`);
}

await check('GET  /api/health', 'GET', '/api/health', null, 200);
await check('GET  /api/admin/stats (no session)', 'GET', '/api/admin/stats', null, 401);
await check('POST /api/admin/login (bad creds)', 'POST', '/api/admin/login', { email: 'nope@example.tld', password: 'wrongpassword' }, 401);
await check('POST /api/auth/login (json body parses)', 'POST', '/api/auth/login', { email: 'nope@example.tld', password: 'wrongpassword' }, 401);
// An auth guard sits in front of every /api route, so an unknown path is
// rejected as unauthenticated before the router can 404 it.
await check('GET  /api/unknown', 'GET', '/api/unknown', null, [401, 404]);

await new Promise<void>((resolve) => server.close(() => resolve()));
console.log(process.exitCode ? 'Simulation FAILED' : 'Simulation OK — entry point behaves like Vercel.');
