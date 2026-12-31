// Records that the server stopped without being asked to and tells Home Assistant (from the first time in 24 hours; CRASH_NOTIFY_AFTER).
// Usage: node notify.mjs <exit code or "unclean"> <reason>
import fs from 'node:fs';

const file = '/data/crashes.json';
const [code = '?', reason = ''] = process.argv.slice(2);
const now = Date.now();
const day = 24 * 3600 * 1000;
let crashes = [];
try { crashes = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
crashes = crashes.filter(c => now - c.at < 7 * day);
crashes.push({ at: now, code, reason });
fs.writeFileSync(file, JSON.stringify(crashes));

const lastDay = crashes.filter(c => now - c.at < day).length;
const threshold = Number(process.env.CRASH_NOTIFY_AFTER || 1);
console.log(`[addon] server stopped unexpectedly (${code}${reason ? ', ' + reason : ''}); ${lastDay} time(s) in the last 24 hours`);
if (lastDay < threshold) process.exit(0);

const token = process.env.SUPERVISOR_TOKEN;
if (!token) { console.log('[addon] no SUPERVISOR_TOKEN, cannot notify Home Assistant'); process.exit(0); }
const lines = crashes.slice(-5).reverse().map(c =>
  `- ${new Date(c.at).toLocaleString('nl-NL', { timeZone: process.env.USER_TIMEZONE || 'Europe/Amsterdam' })}: ${c.code}${c.reason ? ' (' + c.reason + ')' : ''}`);
const body = {
  notification_id: 'zepp_mcp_crashes',
  title: 'Zepp MCP stopped unexpectedly',
  message: `The Zepp MCP app stopped unexpectedly ${lastDay} time(s) in the last 24 hours ` +
    `(${crashes.length} in 7 days). The watchdog restarts it if that is turned on. ` +
    `Exit code 134 or "heap out of memory" in the log means it hit its memory cap.\n\n` + lines.join('\n'),
};
try {
  const r = await fetch('http://supervisor/core/api/services/persistent_notification/create', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  console.log('[addon] notified Home Assistant: HTTP ' + r.status);
} catch (e) {
  console.log('[addon] could not notify Home Assistant: ' + e.message);
}
