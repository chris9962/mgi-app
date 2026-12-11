import { and, eq, sql } from "drizzle-orm";
import { db } from "./db/client";
import { photoChecks } from "./db/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Mỗi dòng ngân hàng chỉ có một lượt chờ: xoá lượt pending cũ rồi thêm lượt mới, trong transaction của thao tác gây ra.
export async function queuePhotoChecks(tx: Tx, customerBankIds: string[]): Promise<void> {
  if (!customerBankIds.length) return;
  // Một tham số cho cả mảng: lưu hướng dẫn có thể xếp lượt cho nhiều dòng hơn giới hạn 65.535 tham số mỗi câu.
  const ids = sql`${sql.param(customerBankIds)}::uuid[]`;
  await tx
    .delete(photoChecks)
    .where(
      and(sql`${photoChecks.customerBankId} = any(${ids})`, eq(photoChecks.status, "pending")),
    );
  await tx.execute(sql`insert into ${photoChecks} (customer_bank_id) select unnest(${ids})`);
  // Postgres chỉ phát thông báo sau commit, worker không đọc trước lúc dòng có thật.
  await tx.execute(sql`select pg_notify('photo_checks', id::text) from unnest(${ids}) id`);
}
