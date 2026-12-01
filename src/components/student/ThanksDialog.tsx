"use client";

import { Heart } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

export function ThanksDialog({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <Dialog open bare title={text} onClose={onClose} width={420}>
      <div className="flex flex-col items-center gap-4 pt-5 text-center">
        <span
          aria-hidden
          className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink"
        >
          <Heart size={28} />
        </span>
        <p className="text-[17px] leading-snug font-semibold">{text}</p>
        <Button large block data-autofocus onClick={onClose}>
          Đóng
        </Button>
      </div>
    </Dialog>
  );
}
