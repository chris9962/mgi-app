"use client";

import { clsx } from "clsx";
import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { STAGE_LABEL, type DeviceSummary, type ProfileStage } from "@/lib/studentDevice";

const STAGE_TONE: Record<ProfileStage, string> = {
  choose: "bg-accent-soft text-accent-ink",
  open: "bg-accent-soft text-accent-ink",
  pending: "bg-warn/15 text-warn-ink",
  passed: "bg-ok-soft text-ok-ink",
  failed: "bg-danger-soft text-danger-ink",
};

// Thông tin học sinh cạnh logo. onOpen: máy có hồ sơ thì bấm để mở hộp hồ sơ; máy chưa có hồ sơ thì chỉ là chữ.
export function ProfileHead({
  name,
  sub,
  locked,
  onOpen,
}: {
  name: string;
  sub: string;
  locked: boolean;
  onOpen?: () => void;
}) {
  const text = (
    <>
      <span className="flex min-w-0 items-center gap-1 text-base leading-tight font-bold tracking-tight">
        <span className="truncate">{name}</span>
        {onOpen && <ChevronDown aria-hidden size={16} className="flex-none text-text-2" />}
      </span>
      {sub && <span className="truncate text-[12.5px] leading-snug text-text-2">{sub}</span>}
    </>
  );
  const box = "-ml-1.5 grid min-h-11 min-w-0 flex-1 content-center rounded-lg px-1.5 text-left";
  if (!onOpen) return <div className={box}>{text}</div>;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      disabled={locked}
      onClick={onOpen}
      className={clsx(box, "text-text enabled:hover:bg-accent-soft/50 disabled:opacity-60")}
    >
      {text}
    </button>
  );
}

export function ProfileSheet({
  open,
  profiles,
  currentId,
  onClose,
  onPick,
  onAdd,
  onRemove,
}: {
  open: boolean;
  profiles: DeviceSummary[];
  currentId: string | null;
  onClose: () => void;
  onPick: (id: string) => void;
  onAdd: () => void;
  onRemove: (profile: DeviceSummary) => Promise<string | null>;
}) {
  const [removing, setRemoving] = useState<DeviceSummary | null>(null);
  return (
    <>
      <Dialog open={open} sheet title="Hồ sơ trên máy này" onClose={onClose}>
        <ul className="flex flex-col gap-2">
          {profiles.map((p) => {
            const on = p.id === currentId;
            return (
              <li
                key={p.id}
                className={clsx(
                  "flex items-center rounded-xl bg-card",
                  on ? "border-2 border-accent" : "border border-line",
                )}
              >
                <button
                  type="button"
                  aria-current={on || undefined}
                  onClick={() => onPick(p.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3.5 text-left text-text"
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span
                      id={`profile-name-${p.id}`}
                      className="text-[13.5px] leading-tight font-semibold"
                    >
                      {p.fullName}
                    </span>
                    <span className="text-xs text-text-2">
                      {[p.className, p.school.name].filter(Boolean).join(" - ")}
                    </span>
                    <span>
                      <span
                        className={clsx(
                          "rounded-full px-2 py-px text-[11px] font-semibold whitespace-nowrap",
                          STAGE_TONE[p.stage],
                        )}
                      >
                        {STAGE_LABEL[p.stage]}
                      </span>
                    </span>
                  </span>
                  {on && (
                    <Check
                      aria-hidden
                      size={16}
                      strokeWidth={3}
                      className="flex-none text-accent"
                    />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Xoá khỏi máy"
                  aria-describedby={`profile-name-${p.id}`}
                  onClick={() => setRemoving(p)}
                  className="mx-1 grid size-11 flex-none place-items-center rounded-full text-danger hover:bg-danger-soft"
                >
                  <Trash2 aria-hidden size={17} />
                </button>
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" block onClick={onAdd}>
          <Plus aria-hidden size={16} />
          Thêm hồ sơ
        </Button>
      </Dialog>
      {removing && (
        <ConfirmDialog
          open
          title="Xoá khỏi máy"
          text={`Xoá hồ sơ ${removing.fullName} khỏi máy này?`}
          confirmLabel="Xoá khỏi máy"
          danger
          onConfirm={async () => {
            const message = await onRemove(removing);
            if (!message) setRemoving(null);
            return message;
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
