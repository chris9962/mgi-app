import { sql } from "drizzle-orm";
import {
  CERT_REMIND_MINUTES,
  CERT_WARN_MINUTES,
  workerProblem,
  type WorkerState,
} from "@/lib/notifications";
import { db } from "./db/client";

// Ghi mốc, trả true khi đây là lần đầu của mốc. cooldown 0: báo đúng một lần; khác 0: mốc cũ hơn ngần đó phút thì báo lại.
export async function claimAlert(key: string, cooldownMinutes: number): Promise<boolean> {
  const rows = await db.execute<{ key: string }>(sql`
    insert into ops_alerts (key, at) values (${key}, now())
    on conflict (key) do update set at = now()
      where ${cooldownMinutes}::int > 0
        and ops_alerts.at < now() - make_interval(mins => ${cooldownMinutes}::int)
    returning key
  `);
  return rows.rows.length > 0;
}

export const clearAlert = (key: string) =>
  db.execute(sql`delete from ops_alerts where key = ${key}`);

export async function workerAlerts(
  names: string[],
  inspect: (name: string) => WorkerState,
  last: Map<string, { id: string; restarts: number }>,
  cooldownMinutes: number,
  now = new Date(),
): Promise<string[]> {
  const lines: string[] = [];
  for (const name of names) {
    const state = inspect(name);
    const before = last.get(name);
    if (state) last.set(name, { id: state.id, restarts: state.restarts });
    // So id để container dựng lại lúc deploy không bị tính là khởi động lại.
    const restarted = state && before?.id === state.id ? state.restarts - before.restarts : 0;
    const problem = workerProblem(name, state, restarted, now);
    if (!problem) {
      await clearAlert(`worker:${name}`);
      continue;
    }
    if (await claimAlert(`worker:${name}`, cooldownMinutes)) lines.push(problem);
  }
  return lines;
}

// Đơn Đợi GCN quá mốc mà chưa báo mốc đó. Mốc tính từ lần đơn vào Đợi GCN gần nhất.
export async function certificateAlerts(): Promise<{ mark: number; codes: string[] }[]> {
  const rows = await db.execute<{ id: string; code: string; minutes: number }>(sql`
    select o.id, o.code,
      floor(extract(epoch from now() - coalesce(h.at, o.created_at)) / 60)::int as minutes
    from insurance_orders o
    left join lateral (
      select max(e.created_at) as at from insurance_order_events e
      where e.order_id = o.id and e.to_status = 'awaiting_certificate'
    ) h on true
    where o.status = 'awaiting_certificate'
      and coalesce(h.at, o.created_at) < now() - make_interval(mins => ${CERT_WARN_MINUTES}::int)
    order by minutes desc, o.code
    limit 200
  `);
  const groups = new Map<number, string[]>();
  for (const r of rows.rows) {
    const mark = r.minutes >= CERT_REMIND_MINUTES ? CERT_REMIND_MINUTES : CERT_WARN_MINUTES;
    if (await claimAlert(`cert:${r.id}:${mark}`, 0))
      groups.set(mark, [...(groups.get(mark) ?? []), r.code]);
  }
  return [...groups].sort(([a], [b]) => b - a).map(([mark, codes]) => ({ mark, codes }));
}

// Mốc của đơn đã xong không còn dùng, mỗi đơn chờ lâu để lại hai dòng.
export async function cleanupCertificateAlerts(keepDays: number): Promise<number> {
  const rows = await db.execute(
    sql`delete from ops_alerts where key like 'cert:%' and at < now() - make_interval(days => ${keepDays}::int) returning key`,
  );
  return rows.rows.length;
}
