// Publishes Zepp's daily step totals to Home Assistant as the long-term statistic "zepp:daily_steps".
// Compiled against the upstream source in the Dockerfile and loaded by addon/preload.mjs.
import { parseConfig } from "./config";
import { ZeppError } from "./errors";
import { createServices, type ServiceContext } from "./services";
import { addIsoDays, parseDateRange } from "./time";
import { fetchBandData } from "./zepp/activity";

const STATISTIC_ID = "zepp:daily_steps";
const NOTIFICATION_ID = "zepp_steps_feed";
const DAY_MS = 86_400_000;
/** Days re-read on every run, so steps the watch uploads late still correct the day they belong to. */
const REREAD_DAYS = 7;
/** Upstream caps one band_data request at 31 days. */
const MAX_DAYS = 31;

export interface StoredDay { date: string; state: number; sum: number }
export interface StatRow { start: string; state: number; sum: number }

/** Oldest day to read: the re-read window, or back to the newest stored day after an outage, within the upstream cap. */
export function windowStart(today: string, newestStored: string | undefined): string {
  const reread = addIsoDays(today, -(REREAD_DAYS - 1));
  const cap = addIsoDays(today, -(MAX_DAYS - 1));
  if (!newestStored) return cap;
  const wanted = newestStored < reread ? newestStored : reread;
  return wanted < cap ? cap : wanted;
}

/**
 * Rows to write. `sum` is a running total, so changing one day moves every later one: rows are rebuilt from the first
 * change onward. A day Zepp leaves out keeps its stored value.
 */
export function planRows(stored: readonly StoredDay[], fresh: ReadonlyMap<string, number>, start: string, timezone: string): StatRow[] {
  const byDate = new Map(stored.map(d => [d.date, d]));
  let sum = stored.filter(d => d.date < start).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.sum ?? 0;
  const dates = [...new Set([...stored.filter(d => d.date >= start).map(d => d.date), ...fresh.keys()])].sort();
  const rows: StatRow[] = [];
  for (const date of dates) {
    const old = byDate.get(date);
    const state = fresh.get(date) ?? old!.state;
    sum += state;
    if (rows.length || !old || old.state !== state || old.sum !== sum) {
      rows.push({ start: new Date(parseDateRange(date, date, timezone).fromMs).toISOString(), state, sum });
    }
  }
  return rows;
}

export function localDate(ms: number, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

/** Runs commands one after another over a single authenticated Home Assistant WebSocket connection. */
async function withHomeAssistant<T>(url: string, token: string, work: (call: (command: object) => Promise<any>) => Promise<T>): Promise<T> {
  const socket = new WebSocket(url);
  let id = 0;
  let settle: { resolve: (v: any) => void; reject: (e: Error) => void } | undefined;
  let failure: Error | undefined;
  const fail = (message: string) => { failure ??= new Error(message); settle?.reject(failure); };
  // The limit is per answer: Zepp is read between two commands and may take longer.
  const next = () => {
    const timer = setTimeout(() => fail("Home Assistant did not answer within 30 s"), 30_000);
    return new Promise<any>((resolve, reject) => { if (failure) reject(failure); else settle = { resolve, reject }; }).finally(() => clearTimeout(timer));
  };
  socket.addEventListener("error", () => fail("Home Assistant WebSocket connection failed"));
  socket.addEventListener("close", () => fail("Home Assistant closed the connection"));
  socket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data));
    if (message.type === "auth_required") socket.send(JSON.stringify({ type: "auth", access_token: token }));
    else if (message.type === "auth_invalid") fail("Home Assistant refused the app's token");
    else if (message.type === "auth_ok") settle?.resolve(undefined);
    else if (message.type === "result" && message.id === id) {
      if (message.success) settle?.resolve(message.result);
      else settle?.reject(new Error(`Home Assistant: ${message.error?.code}: ${message.error?.message}`));
    }
  });
  try {
    await next();
    return await work(command => { const answer = next(); socket.send(JSON.stringify({ ...command, id: ++id })); return answer; });
  } finally {
    socket.close();
  }
}

export async function publishSteps(ctx: ServiceContext, ha: { url: string; token: string }, now = Date.now()): Promise<{ from: string; written: number; today: number | undefined }> {
  const timezone = ctx.config.USER_TIMEZONE;
  const today = localDate(now, timezone);
  return withHomeAssistant(ha.url, ha.token, async call => {
    const history = await call({
      type: "recorder/statistics_during_period", statistic_ids: [STATISTIC_ID], period: "hour",
      start_time: new Date(now - 400 * DAY_MS).toISOString(), types: ["state", "sum"]
    });
    const stored: StoredDay[] = (history[STATISTIC_ID] ?? []).map((r: any) => ({ date: localDate(r.start, timezone), state: r.state ?? 0, sum: r.sum ?? 0 }));
    const from = windowStart(today, stored.at(-1)?.date);
    const { daily } = await fetchBandData(ctx, from, today, timezone, "ha-steps");
    const fresh = new Map(daily.flatMap(d => (d.steps !== undefined && d.date >= from && d.date <= today ? [[d.date, Math.round(d.steps)] as const] : [])));
    // An empty answer is a fault, not a week without steps: report it instead of looking healthy.
    if (!fresh.size) throw new Error(`Zepp returned no step totals for ${from} to ${today}`);
    const stats = planRows(stored, fresh, from, timezone);
    if (stats.length) {
      await call({
        type: "recorder/import_statistics",
        metadata: { statistic_id: STATISTIC_ID, source: "zepp", name: "Zepp daily steps", unit_of_measurement: "steps", unit_class: null, has_mean: false, mean_type: 0, has_sum: true },
        stats
      });
    }
    return { from, written: stats.length, today: fresh.get(today) };
  });
}

async function notify(service: "create" | "dismiss", body: object): Promise<void> {
  const response = await fetch(`http://supervisor/core/api/services/persistent_notification/${service}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SUPERVISOR_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ notification_id: NOTIFICATION_ID, ...body }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

export function startStepsFeed(): void {
  const log = (message: string) => console.log(`[steps] ${message}`);
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return log("no SUPERVISOR_TOKEN, feed not started");
  const everyMs = Number(process.env.STEPS_INTERVAL_MINUTES || 30) * 60_000;
  const ctx = createServices(parseConfig({
    MCP_SECRET: process.env.MCP_SECRET ?? "", ZEPP_APP_TOKEN: process.env.ZEPP_APP_TOKEN ?? "", ZEPP_USER_ID: process.env.ZEPP_USER_ID ?? "",
    ZEPP_REGION_HOST: process.env.ZEPP_REGION_HOST ?? "", USER_TIMEZONE: process.env.USER_TIMEZONE ?? ""
  }));
  let failingSince: number | undefined;
  let notified: boolean | undefined; // undefined: unknown after a restart, so the first success clears any old notification
  const tell = async (service: "create" | "dismiss", body: object = {}) => {
    try { await notify(service, body); notified = service === "create"; } catch (e) { log(`notification ${service} failed: ${(e as Error).message}`); }
  };
  const run = async () => {
    try {
      const result = await publishSteps(ctx, { url: "ws://supervisor/core/websocket", token });
      if (result.written) log(`wrote ${result.written} day(s), read from ${result.from}, today ${result.today ?? "not reported yet"}`);
      failingSince = undefined;
      if (notified !== false) await tell("dismiss");
    } catch (e) {
      const error = e as Error;
      failingSince ??= Date.now();
      log(`update failed: ${error.message}`);
      const expired = error instanceof ZeppError && error.kind === "auth_expired";
      if (!notified && (expired || Date.now() - failingSince >= 4 * 3_600_000)) {
        await tell("create", {
          title: "Zepp steps are not updating",
          message: expired
            ? "Zepp no longer accepts the login token. Enter a new `zepp_app_token` in the Zepp MCP app's configuration. Missed days (up to 31) are filled in afterwards."
            : `The last update failed: ${error.message}. The Zepp MCP app keeps retrying; missed days (up to 31) are filled in afterwards.`
        });
      }
    }
  };
  // Each run schedules the next, so a slow one can never overlap another.
  const loop = async () => { await run(); setTimeout(loop, everyMs).unref(); };
  setTimeout(loop, 15_000).unref();
  log(`publishing daily steps to ${STATISTIC_ID} every ${everyMs / 60_000} min`);
}
