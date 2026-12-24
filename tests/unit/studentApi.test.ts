import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { studentApi } from "../../src/lib/studentApi";
import { writeProfiles, writeTab } from "../../src/lib/studentDevice";

const SCHOOL = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const ANH = { id: "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f", schoolId: SCHOOL, token: "a".repeat(43) };

class MemoryStorage {
  private items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

const saved = { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage };
const fetchSpy = spyOn(globalThis, "fetch");
const sent = () => fetchSpy.mock.calls.map(([, init]) => new Headers(init?.headers));

beforeEach(() => {
  Object.assign(globalThis, {
    localStorage: new MemoryStorage(),
    sessionStorage: new MemoryStorage(),
  });
  writeProfiles(localStorage, [ANH]);
  fetchSpy.mockImplementation((async () => Response.json({})) as unknown as typeof fetch);
});
afterEach(() => fetchSpy.mockReset());
afterAll(() => {
  fetchSpy.mockRestore();
  Object.assign(globalThis, saved);
});

describe("token gửi kèm request của web học sinh", () => {
  test("tab mở hồ sơ trên máy: gửi token và id của hồ sơ đó", async () => {
    writeTab(sessionStorage, { customerId: ANH.id });
    expect(await studentApi("POST", "/api/customers/me/banks", { bankIds: [] })).toMatchObject({
      ok: true,
    });
    expect(sent()[0].get("authorization")).toBe(`Bearer ${ANH.token}`);
    expect(sent()[0].get("x-customer-id")).toBe(ANH.id);
  });

  test("tab ở bước 1 của hồ sơ mới: không gửi request, trình duyệt không tự gửi cookie của hồ sơ đăng nhập sau cùng", async () => {
    writeTab(sessionStorage, { schoolId: SCHOOL });
    expect(await studentApi("POST", "/api/customers/me/banks", { bankIds: [] })).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("tab chưa mở hồ sơ nào: không gửi request", async () => {
    expect(await studentApi("GET", "/api/customers/me")).toMatchObject({ ok: false, status: 401 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("route không cần hồ sơ (as: false): gửi không kèm token, kể cả khi tab đang mở hồ sơ", async () => {
    writeTab(sessionStorage, { customerId: ANH.id });
    await studentApi("GET", `/api/schools/${SCHOOL}`, undefined, { as: false });
    expect(sent()[0].has("authorization")).toBe(false);
    expect(sent()[0].has("x-customer-id")).toBe(false);
  });

  test("keepalive: request gửi lúc bấm Mở link QR vẫn tới máy chủ khi trang đã rời đi", async () => {
    writeTab(sessionStorage, { customerId: ANH.id });
    const body = { customerBankId: SCHOOL, step: "link" };
    await studentApi("POST", "/api/customers/me/guide", body, { keepalive: true });
    await studentApi("POST", "/api/customers/me/guide", body);
    expect(fetchSpy.mock.calls.map(([, init]) => init?.keepalive)).toEqual([true, undefined]);
  });
});
