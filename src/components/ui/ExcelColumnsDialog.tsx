"use client";

import { useState } from "react";
import { EXPORT_COLUMNS, type ExportScreen } from "@/lib/exportColumns";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Dialog } from "./Dialog";

const storageKey = (screen: ExportScreen) => `excel-hidden-columns:${screen}`;

// Hộp chỉ dựng khi bấm nút nên đọc localStorage ngay lúc khởi tạo được.
function readHidden(screen: ExportScreen): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(screen)) ?? "[]");
    return Array.isArray(saved) ? saved.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

// Chép ExcelColumnsDialog của mgst-app: cột bỏ tick lưu theo máy và theo trang, lần xuất sau giữ nguyên.
export function ExcelColumnsDialog({
  screen,
  exporting,
  error,
  onClose,
  onExport,
}: {
  screen: ExportScreen;
  exporting: boolean;
  error: string;
  onClose: () => void;
  onExport: (keys: string[]) => void;
}) {
  const columns = EXPORT_COLUMNS[screen];
  const [hidden, setHidden] = useState(() => readHidden(screen));
  const selected = columns.filter((c) => !hidden.includes(c.key)).map((c) => c.key);
  const groups = [...new Set(columns.map((c) => c.group))];

  function toggle(key: string, on: boolean) {
    const next = on ? hidden.filter((k) => k !== key) : [...hidden, key];
    localStorage.setItem(storageKey(screen), JSON.stringify(next));
    setHidden(next);
  }

  return (
    <Dialog
      open
      title="Xuất Excel"
      onClose={onClose}
      dismissible={!exporting}
      footer={
        <>
          <Button variant="secondary" disabled={exporting} onClick={onClose}>
            Huỷ
          </Button>
          <Button disabled={exporting || selected.length === 0} onClick={() => onExport(selected)}>
            {exporting ? "Đang xuất…" : "Xuất Excel"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {groups.map((group) => (
          <fieldset key={group} className="m-0 rounded-[10px] border border-line px-3.5 py-3">
            <legend className="px-1.5 text-[12.5px] text-text-2">{group}</legend>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 max-[480px]:grid-cols-1">
              {columns
                .filter((c) => c.group === group)
                .map((c) => (
                  <Checkbox
                    key={c.key}
                    label={c.label}
                    checked={!hidden.includes(c.key)}
                    onChange={(e) => toggle(c.key, e.target.checked)}
                  />
                ))}
            </div>
          </fieldset>
        ))}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
