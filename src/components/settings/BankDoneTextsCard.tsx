"use client";

import { MessageSquareText, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead, rowIconButton } from "@/components/ui/DataTable";
import { BankDoneTextDialog, type BankDoneTextRow } from "./BankDoneTextDialog";

export function BankDoneTextsCard({ rows }: { rows: BankDoneTextRow[] }) {
  const [dialog, setDialog] = useState<BankDoneTextRow | "new" | null>(null);
  return (
    <Card
      title="Bộ câu"
      icon={<MessageSquareText size={17} aria-hidden />}
      meta={`${rows.length} bộ câu`}
      action={
        <Button onClick={() => setDialog("new")}>
          <Plus size={16} aria-hidden />
          Thêm bộ câu
        </Button>
      }
    >
      <DataTable caption="Bộ câu và thao tác">
        <TableHead columns={["Bộ câu", "Thao tác"]} />
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>
                <button
                  type="button"
                  className={rowIconButton}
                  aria-label={`Sửa bộ câu ${r.name}`}
                  title="Sửa bộ câu"
                  onClick={() => setDialog(r)}
                >
                  <Pencil size={16} aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {!rows.length && <EmptyRow colSpan={2}>Chưa có bộ câu nào.</EmptyRow>}
        </tbody>
      </DataTable>
      {dialog && (
        <BankDoneTextDialog
          initial={dialog === "new" ? undefined : dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </Card>
  );
}
