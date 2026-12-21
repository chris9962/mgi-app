"use client";

import { Download, Pencil, Plus, QrCode, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { rowActions, rowIconButton } from "@/components/ui/DataTable";
import { apiSend } from "@/lib/api";
import { ClassFormDialog } from "./ClassFormDialog";
import { CopyLinkButton } from "./SchoolActions";

export function AddClassButton({ schoolId }: { schoolId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden />
        Thêm lớp
      </Button>
      {open && <ClassFormDialog schoolId={schoolId} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ClassActions({
  schoolId,
  schoolName,
  schoolClass,
  empty,
  link,
}: {
  schoolId: string;
  schoolName: string;
  schoolClass: { id: string; name: string; active: boolean };
  // Chủ dự án chốt 2026-12-21: chỉ lớp chưa có hồ sơ mới sửa tên, xoá được.
  empty: boolean;
  link: string;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"qr" | "edit" | "delete" | "toggle" | null>(null);
  const { id, name, active } = schoolClass;
  const qrUrl = `/api/admin/classes/${id}/qr`;
  return (
    <span className={rowActions}>
      <CopyLinkButton link={link} name={`lớp ${name}`} />
      <button
        type="button"
        className={rowIconButton}
        aria-label={`Xem QR của lớp ${name}`}
        title="Xem QR"
        onClick={() => setDialog("qr")}
      >
        <QrCode size={16} aria-hidden />
      </button>
      <a
        href={qrUrl}
        className={rowIconButton}
        aria-label={`Tải ảnh QR của lớp ${name}`}
        title="Tải ảnh QR"
      >
        <Download size={16} aria-hidden />
      </a>
      {empty && (
        <>
          <button
            type="button"
            className={rowIconButton}
            aria-label={`Sửa lớp ${name}`}
            title="Sửa lớp"
            onClick={() => setDialog("edit")}
          >
            <Pencil size={16} aria-hidden />
          </button>
          <button
            type="button"
            className={rowIconButton}
            aria-label={`Xoá lớp ${name}`}
            title="Xoá lớp"
            onClick={() => setDialog("delete")}
          >
            <Trash2 size={16} aria-hidden />
          </button>
        </>
      )}
      <button
        type="button"
        className="h-9 rounded-[10px] px-2.5 text-sm font-semibold text-accent-ink hover:bg-surface"
        onClick={() => setDialog("toggle")}
      >
        {active ? "Đóng" : "Mở lại"}
      </button>
      {dialog === "qr" && (
        <Dialog open title={`${schoolName} - ${name}`} width={440} onClose={() => setDialog(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- route kiểm quyền, next/image không tải được */}
          <img
            src={qrUrl}
            alt={`QR của lớp ${name}`}
            width={2352}
            height={2352}
            className="h-auto w-full rounded-[10px] bg-white"
          />
        </Dialog>
      )}
      {dialog === "edit" && (
        <ClassFormDialog
          schoolId={schoolId}
          initial={{ id, name }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          open
          title="Xoá lớp"
          text={`Xoá ${name}?`}
          confirmLabel="Xoá lớp"
          danger
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const r = await apiSend("DELETE", `/api/admin/classes/${id}`);
            if (!r.ok) return r.message;
            setDialog(null);
            router.refresh();
            return null;
          }}
        />
      )}
      {dialog === "toggle" && (
        <ConfirmDialog
          open
          title={active ? "Đóng lớp" : "Mở lại lớp"}
          text={active ? `Đóng ${name}?` : `Mở lại ${name}?`}
          confirmLabel={active ? "Đóng" : "Mở lại"}
          danger={active}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/classes/${id}/active`, { active: !active });
            if (!r.ok) return r.message;
            setDialog(null);
            router.refresh();
            return null;
          }}
        />
      )}
    </span>
  );
}
