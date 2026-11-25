import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const stages = (dockerfile: string) =>
  [...dockerfile.matchAll(/^FROM \S+ AS (\S+)$/gm)].map((m) => m[1]);

describe("Docker", () => {
  test("Next dựng bản standalone để image chạy bun server.js", () => {
    expect(read("next.config.ts")).toMatch(/output:\s*"standalone"/);
  });

  test("Dockerfile có tầng app, worker Zalo, worker PVI, worker kiểm ảnh; tầng cuối là app để build thiếu --target vẫn ra app", () => {
    const names = stages(read("Dockerfile"));
    expect(names).toEqual(
      expect.arrayContaining(["runner", "zalo-worker", "pvi-worker", "photo-check"]),
    );
    expect(names).not.toContain("compress-worker");
    expect(names.at(-1)).toBe("runner");
  });

  test("mọi script Dockerfile chép vào image đều được .dockerignore mở lại", () => {
    const copied = [...read("Dockerfile").matchAll(/^COPY (scripts\/\S+) /gm)].map((m) => m[1]);
    expect(copied.length).toBeGreaterThanOrEqual(4);
    const ignore = read(".dockerignore").split("\n");
    const opened = ignore.filter((l) => l.startsWith("!scripts/")).map((l) => l.slice(1));
    expect(opened.toSorted()).toEqual([...new Set(copied)].toSorted());
  });

  test("tầng worker PVI có poppler-utils và phông chữ để đổi giấy chứng nhận PDF sang ảnh", () => {
    const stage = read("Dockerfile")
      .split(/^FROM \S+ AS pvi-worker$/m)[1]
      .split(/^FROM /m)[0];
    for (const pack of ["poppler-utils", "ttf-liberation", "font-noto"])
      expect(stage).toContain(pack);
    expect(stage).toMatch(/^USER (?!root)\S+$/m);
  });

  test("tầng app chạy bằng user thường, healthcheck gọi /login kèm Host tên miền quản lý", () => {
    const runner = read("Dockerfile").split(/^FROM \S+ AS runner$/m)[1];
    expect(runner).toMatch(/^USER (?!root)\S+$/m);
    expect(runner).toMatch(/HEALTHCHECK[\s\S]*Host: \$\{?ADMIN_HOST[\s\S]*\/login/);
    expect(runner).toContain('CMD ["bun", "server.js"]');
  });

  test(".dockerignore chặn file env, node_modules, .next, .git", () => {
    const ignore = read(".dockerignore")
      .split("\n")
      .map((l) => l.trim());
    for (const entry of [".env", ".env.*", "node_modules", ".next", ".git"])
      expect(ignore).toContain(entry);
  });
});
