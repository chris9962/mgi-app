export const HINT_SHOW_MS = 4_000;
export const HINT_GAP_MS = 60_000;

type Deps = {
  now: () => number;
  setTimer: (fn: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  dialogOpen: () => boolean;
  watchDialogs: (onChange: () => void) => () => void;
  closed: () => boolean;
  markClosed: () => void;
};

type Phase = "idle" | "shown" | "gap" | "waitDialog" | "closed";

// Plan 2026-12-14: nhịp hiện 4 giây, ẩn 1 phút chạy theo lượt mở web chứ không theo màn, nên chuyển bước không làm lời nhắc hiện lại ngay.
export function createSupportHint(deps: Deps) {
  const listeners = new Set<() => void>();
  let phase: Phase = "idle";
  // Lúc tự ẩn khi đang hiện, lúc hiện lại khi đang chờ.
  let nextAt = 0;
  let timer: number | null = null;
  let unwatch: (() => void) | null = null;

  const emit = () => listeners.forEach((fn) => fn());
  const stopTimer = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };
  const schedule = () => {
    stopTimer();
    timer = deps.setTimer(tick, Math.max(0, nextAt - deps.now()));
  };
  const toGap = (from: number) => {
    phase = "gap";
    nextAt = from + HINT_GAP_MS;
    schedule();
  };
  const showNow = () => {
    if (deps.dialogOpen()) {
      phase = "waitDialog";
      stopTimer();
      return;
    }
    phase = "shown";
    nextAt = deps.now() + HINT_SHOW_MS;
    schedule();
  };
  function tick() {
    timer = null;
    if (phase === "shown") toGap(deps.now());
    else if (phase === "gap") showNow();
    emit();
  }
  const onDialogs = () => {
    const open = deps.dialogOpen();
    if (open && phase === "shown") {
      phase = "waitDialog";
      stopTimer();
      emit();
    } else if (!open && phase === "waitDialog") toGap(deps.now());
  };

  const start = () => {
    if (phase === "closed") return;
    if (deps.closed()) {
      phase = "closed";
      return;
    }
    unwatch = deps.watchDialogs(onDialogs);
    const now = deps.now();
    if (phase === "idle") showNow();
    else if (phase === "waitDialog") onDialogs();
    else if (phase === "shown" && now >= nextAt) toGap(nextAt);
    else schedule();
    emit();
  };
  const stop = () => {
    stopTimer();
    unwatch?.();
    unwatch = null;
  };

  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      if (listeners.size === 1) start();
      return () => {
        listeners.delete(fn);
        if (listeners.size === 0) stop();
      };
    },
    shown: () => phase === "shown",
    close() {
      deps.markClosed();
      phase = "closed";
      stop();
      emit();
    },
  };
}
