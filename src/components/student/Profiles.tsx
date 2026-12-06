"use client";

import { clsx } from "clsx";
import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { STAGE_LABEL, type DeviceSummary, type ProfileStage } from "@/lib/studentDevice";

// Tên gọi của học sinh là hai chữ cuối của họ tên.
export const initialsOf = (fullName: string) =>
  fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

const STAGE_TONE: Record<ProfileStage, string> = {
  choose: "bg-accent-soft text-accent-ink",
  open: "bg-accent-soft text-accent-ink",
  pending: "bg-warn/15 text-warn-ink",
  passed: "bg-ok-soft text-ok-ink",
  failed: "bg-danger-soft text-danger-ink",
};

function Avatar({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid size-[30px] flex-none place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-ink"
    >
      {children}
    </span>
  );
}

export function ProfileBar({
  name,
  sub,
  isNew,
  count,
  locked,
  onOpen,
}: {
  name: string;
  sub: string;
  isNew: boolean;
  count: number;
  locked: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      disabled={locked}
      onClick={onOpen}
      className="mb-4 flex w-full items-center gap-2.5 rounded-xl border border-line bg-card px-2.5 py-2 text-left text-text disabled:opacity-60"
    >
      <Avatar>{isNew ? <Plus size={15} strokeWidth={2.5} /> : initialsOf(name)}</Avatar>
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-[13.5px] leading-tight font-semibold">{name}</span>
        {sub && <span className="truncate text-xs text-text-2">{sub}</span>}
      </span>
      <span className="flex flex-none items-center gap-0.5 text-xs whitespace-nowrap text-text-2">
        {count} hồ sơ
        <ChevronDown aria-hidden size={14} />
      </span>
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
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left text-text"
                >
                  <Avatar>{initialsOf(p.fullName)}</Avatar>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span
                      id={`profile-name-${p.id}`}
                      className="text-[13.5px] leading-tight font-semibold"
                    >
                      {p.fullName}
                    </span>
                    <span className="text-xs text-text-2">
                      {p.className} - {p.school.name}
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
