import { describe, expect, test } from "bun:test";
import pkg from "../../package.json";
import { isImageKey } from "../../src/lib/imageKey";
import { can } from "../../src/lib/permissions";
import { releaseById, RELEASES, sectionsFor } from "../../src/lib/releases";
import type { Release } from "../../src/lib/releases/types";
import type { SessionUser } from "../../src/lib/types";

const staff: SessionUser = {
  id: "u",
  username: "u",
  fullName: "U",
  role: "staff",
  title: "",
  phone: null,
  permissions: [],
  managedBankIds: [],
};

const shots = RELEASES.flatMap((r) =>
  r.sections.flatMap((s) => (s.steps ?? []).map((step) => step.shot)),
);
const texts = RELEASES.flatMap((r) => [
  r.title,
  r.summary,
  ...r.sections.flatMap((s) => [
    s.title,
    ...s.items,
    ...(s.steps ?? []).flatMap((step) => [
      step.text,
      step.shot.alt,
      ...step.shot.markers.map((m) => m.label),
    ]),
  ]),
]);

describe("dữ liệu bản cập nhật", () => {
  test("bản mới nhất đứng đầu và trùng version trong package.json", () => {
    expect(RELEASES[0].version).toBe(pkg.version);
  });

  test("id là ngày có thật dạng YYYY-MM-DD, không trùng, mới đứng trước cũ", () => {
    for (const r of RELEASES) expect(new Date(r.id).toISOString().slice(0, 10)).toBe(r.id);
    const ids = RELEASES.map((r) => r.id);
    expect(ids).toEqual([...new Set(ids)].sort().reverse());
  });

  test("version dạng x.y.z và giảm dần theo thứ tự trong mảng", () => {
    const versions = RELEASES.map((r) => r.version);
    for (const v of versions) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(versions).toEqual([...versions].sort(Bun.semver.order).reverse());
    expect(new Set(versions).size).toBe(versions.length);
  });

  test("tên bản ghi đúng ngày của id", () => {
    for (const r of RELEASES)
      expect(r.title).toBe(`Cập nhật ngày ${r.id.split("-").reverse().join("/")}`);
  });

  test("mọi bản có tóm tắt, mọi mục có tên và ít nhất một dòng hoặc một bước", () => {
    for (const r of RELEASES) {
      expect(r.summary.trim()).not.toBe("");
      expect(r.sections.length).toBeGreaterThan(0);
      for (const s of r.sections) {
        expect(s.title.trim()).not.toBe("");
        expect(s.items.length + (s.steps?.length ?? 0)).toBeGreaterThan(0);
      }
    }
  });

  test("câu chữ không có dấu gạch ngang dài, dấu chấm giữa, không xưng Bạn", () => {
    expect(texts.filter((t) => /[—–·]|\bBạn\b/i.test(t))).toEqual([]);
  });

  test("ảnh của bước nằm ở thư mục releases trên S3", () => {
    expect(shots.filter((s) => !isImageKey(s.key, "releases"))).toEqual([]);
  });
});

describe("releaseById", () => {
  test("có thì trả đúng bản, không có thì trả undefined", () => {
    expect(releaseById(RELEASES[0].id)).toBe(RELEASES[0]);
    expect(releaseById("1999-01-01")).toBeUndefined();
    expect(releaseById("")).toBeUndefined();
  });
});

describe("sectionsFor", () => {
  const release: Release = {
    id: "2026-01-01",
    version: "0.0.1",
    title: "Cập nhật ngày 01/01/2026",
    summary: "x",
    sections: [
      { title: "Chung", items: ["a"] },
      { title: "Vận hành", items: ["b"], visibleTo: (u) => can(u, "system") },
      { title: "Voucher", items: ["c"], visibleTo: (u) => can(u, "vouchers") },
    ],
  };
  const titles = (user: SessionUser) => sectionsFor(release, user).map((s) => s.title);

  test("mục không gắn visibleTo thì mọi người thấy; mục gắn visibleTo theo quyền", () => {
    expect(titles(staff)).toEqual(["Chung"]);
    expect(titles({ ...staff, permissions: ["vouchers"] })).toEqual(["Chung", "Voucher"]);
    expect(titles({ ...staff, role: "manager" })).toEqual(["Chung", "Voucher"]);
    expect(titles({ ...staff, role: "admin" })).toEqual(["Chung", "Vận hành", "Voucher"]);
  });
});
