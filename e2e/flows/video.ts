// Video chiếu cho người dùng: không ghi tên file, tên bước (chốt 2026-12-06); con trỏ chỉ chỗ bấm, lời giải thích viết bằng note().
export const flowVideo = (width: number, height: number) =>
  ({
    mode: "on",
    size: { width, height },
    show: { actions: { position: "bottom-right", fontSize: 12 } },
  }) as const;
