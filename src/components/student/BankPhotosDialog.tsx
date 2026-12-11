"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import type { StudentBank } from "@/lib/studentState";
import { PhotoSlot } from "./PhotoSlot";

// Ngân hàng Chờ kiểm tra: ảnh mới thay ảnh cũ ngay, không gửi lại (chốt 2026-12-11).
export function BankPhotosDialog({
  bank,
  onClose,
  onChange,
}: {
  bank: StudentBank;
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const [sampleAt, setSampleAt] = useState<number | null>(null);
  const samples = bank.slots.flatMap((s) =>
    s.sampleUrl
      ? [{ slotId: s.id, src: s.sampleUrl, alt: `Ảnh mẫu ${s.name}`, caption: s.name }]
      : [],
  );
  return (
    <Dialog
      open
      sheet
      title={`Ảnh ${bank.name}`}
      onClose={onClose}
      footer={
        <Button large block onClick={onClose}>
          Xong
        </Button>
      }
    >
      <ul className="flex flex-col gap-4">
        {bank.slots.map((slot) => (
          <PhotoSlot
            key={slot.id}
            customerBankId={bank.id}
            slot={slot}
            onSaved={onChange}
            onBusy={() => undefined}
            onViewSample={() => setSampleAt(samples.findIndex((s) => s.slotId === slot.id))}
          />
        ))}
      </ul>
      {sampleAt !== null && (
        <ImageLightbox photos={samples} startIndex={sampleAt} onClose={() => setSampleAt(null)} />
      )}
    </Dialog>
  );
}
