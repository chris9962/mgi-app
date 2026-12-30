"use client";

import { NotebookPen } from "lucide-react";
import { useState } from "react";
import { rowIconButton } from "@/components/ui/DataTable";
import { NoteDialog } from "./ReviewActions";

export function CustomerNoteButton({
  customerId,
  fullName,
  note,
}: {
  customerId: string;
  fullName: string;
  note: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Ghi chú cho ${fullName}`}
        className={rowIconButton}
      >
        <NotebookPen size={16} aria-hidden />
      </button>
      {open && (
        <NoteDialog
          title="Ghi chú"
          label={`Ghi chú cho ${fullName}`}
          url={`/api/admin/customers/${customerId}/note`}
          note={note}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
