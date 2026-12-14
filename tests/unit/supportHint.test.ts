import { describe, expect, test } from "bun:test";
import { HINT_GAP_MS, HINT_SHOW_MS, createSupportHint } from "../../src/lib/supportHint";

function setup({ closed = false, dialog = false } = {}) {
  let now = 0;
  let seq = 0;
  let timers: { id: number; at: number; fn: () => void }[] = [];
  let dialogOpen = dialog;
  let onDialogs: (() => void) | null = null;
  let isClosed = closed;
  let changes = 0;
  const hint = createSupportHint({
    now: () => now,
    setTimer: (fn, ms) => {
      timers.push({ id: ++seq, at: now + ms, fn });
      return seq;
    },
    clearTimer: (id) => {
      timers = timers.filter((t) => t.id !== id);
    },
    dialogOpen: () => dialogOpen,
    watchDialogs: (fn) => {
      onDialogs = fn;
      return () => {
        onDialogs = null;
      };
    },
    closed: () => isClosed,
    markClosed: () => {
      isClosed = true;
    },
  });
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      now = due.at;
      due.fn();
    }
    now = end;
  };
  const mount = () => hint.subscribe(() => changes++);
  const setDialog = (open: boolean) => {
    dialogOpen = open;
    onDialogs?.();
  };
  return {
    hint,
    advance,
    mount,
    setDialog,
    isClosed: () => isClosed,
    timers: () => timers.length,
    changes: () => changes,
  };
}

describe("lời nhắc cạnh nút Zalo", () => {
  test("lần đầu nút Zalo hiện ra trong lượt mở web thì lời nhắc hiện ngay", () => {
    const s = setup();
    expect(s.hint.shown()).toBe(false);
    s.mount();
    expect(s.hint.shown()).toBe(true);
  });

  test("tự ẩn sau 4 giây, 1 phút sau hiện lại, lặp lại", () => {
    const s = setup();
    s.mount();
    s.advance(HINT_SHOW_MS - 1);
    expect(s.hint.shown()).toBe(true);
    s.advance(1);
    expect(s.hint.shown()).toBe(false);
    s.advance(HINT_GAP_MS - 1);
    expect(s.hint.shown()).toBe(false);
    s.advance(1);
    expect(s.hint.shown()).toBe(true);
    s.advance(HINT_SHOW_MS);
    expect(s.hint.shown()).toBe(false);
    s.advance(HINT_GAP_MS);
    expect(s.hint.shown()).toBe(true);
  });

  test("báo cho màn mỗi lần hiện và ẩn", () => {
    const s = setup();
    s.mount();
    const before = s.changes();
    s.advance(HINT_SHOW_MS);
    expect(s.changes()).toBe(before + 1);
  });

  test("bấm × thì ẩn ngay, lưu vào máy và không hiện lại", () => {
    const s = setup();
    s.mount();
    s.hint.close();
    expect(s.hint.shown()).toBe(false);
    expect(s.isClosed()).toBe(true);
    s.advance(10 * HINT_GAP_MS);
    expect(s.hint.shown()).toBe(false);
    expect(s.timers()).toBe(0);
  });

  test("máy đã bấm × thì lượt mở web sau không hiện lời nhắc", () => {
    const s = setup({ closed: true });
    s.mount();
    s.advance(10 * HINT_GAP_MS);
    expect(s.hint.shown()).toBe(false);
  });

  test("chuyển bước không làm lời nhắc hiện lại ngay, giữ nhịp 1 phút", () => {
    const s = setup();
    const leave = s.mount();
    s.advance(HINT_SHOW_MS + 10_000);
    leave();
    s.mount();
    expect(s.hint.shown()).toBe(false);
    s.advance(HINT_GAP_MS - 10_000 - 1);
    expect(s.hint.shown()).toBe(false);
    s.advance(1);
    expect(s.hint.shown()).toBe(true);
  });

  test("chuyển bước lúc lời nhắc đang hiện thì vẫn tự ẩn đúng 4 giây", () => {
    const s = setup();
    const leave = s.mount();
    s.advance(1_000);
    leave();
    s.mount();
    expect(s.hint.shown()).toBe(true);
    s.advance(HINT_SHOW_MS - 1_000);
    expect(s.hint.shown()).toBe(false);
  });

  test("màn không có nút Zalo thì không chạy hẹn giờ", () => {
    const s = setup();
    const leave = s.mount();
    leave();
    expect(s.timers()).toBe(0);
  });

  test("lời nhắc tới lượt hiện lúc hộp đang mở thì chờ hộp đóng rồi tính lại 1 phút", () => {
    const s = setup();
    s.mount();
    s.advance(HINT_SHOW_MS);
    s.setDialog(true);
    s.advance(HINT_GAP_MS + 30_000);
    expect(s.hint.shown()).toBe(false);
    s.setDialog(false);
    s.advance(HINT_GAP_MS - 1);
    expect(s.hint.shown()).toBe(false);
    s.advance(1);
    expect(s.hint.shown()).toBe(true);
  });

  test("hộp mở lúc lời nhắc đang hiện thì lời nhắc ẩn, đóng hộp thì 1 phút sau hiện", () => {
    const s = setup();
    s.mount();
    s.advance(1_000);
    s.setDialog(true);
    expect(s.hint.shown()).toBe(false);
    s.advance(5_000);
    s.setDialog(false);
    s.advance(HINT_GAP_MS - 1);
    expect(s.hint.shown()).toBe(false);
    s.advance(1);
    expect(s.hint.shown()).toBe(true);
  });

  test("hộp mở rồi đóng trong lúc chờ thì lời nhắc giữ nhịp", () => {
    const s = setup();
    s.mount();
    s.advance(HINT_SHOW_MS + 10_000);
    s.setDialog(true);
    s.advance(10_000);
    s.setDialog(false);
    s.advance(HINT_GAP_MS - 20_000);
    expect(s.hint.shown()).toBe(true);
  });

  test("hộp đang mở lúc nút Zalo hiện ra lần đầu thì chờ hộp đóng rồi 1 phút", () => {
    const s = setup({ dialog: true });
    s.mount();
    expect(s.hint.shown()).toBe(false);
    s.advance(30_000);
    s.setDialog(false);
    s.advance(HINT_GAP_MS - 1);
    expect(s.hint.shown()).toBe(false);
    s.advance(1);
    expect(s.hint.shown()).toBe(true);
  });
});
