import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { pviRequest } from "../../src/server/pvi/client";
import { pviBase, readPviConfig } from "../../src/server/pvi/config";
import { forwardToPviTest } from "../../src/server/pvi/testProxy";

const TOKEN = "t".repeat(64);
const NAMES = [
  "PVI_API_ENV",
  "PVI_API_CPID",
  "PVI_API_KEY",
  "PVI_API_CERTIFICATE_EMAIL",
  "PVI_TEST_PROXY_URL",
  "PVI_TEST_PROXY_TOKEN",
];
const before = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));
const restore = () => {
  for (const name of NAMES)
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
};

const spy = spyOn(globalThis, "fetch");
const log = spyOn(console, "info");
const answer = (body: string, status = 200) =>
  spy.mockImplementation(
    (async () =>
      new Response(body, {
        status,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch,
  );

beforeEach(() => {
  process.env.PVI_TEST_PROXY_TOKEN = TOKEN;
  log.mockImplementation(() => {});
});
afterEach(() => {
  spy.mockReset();
  log.mockReset();
  restore();
});
afterAll(() => {
  spy.mockRestore();
  log.mockRestore();
});

const call = (endpoint: string, body = "{}", token: string | null = TOKEN) =>
  forwardToPviTest(
    new Request(`https://admin.example.com/api/admin/pvi-test/${endpoint}`, {
      method: "POST",
      headers: token === null ? {} : { "x-pvi-proxy-token": token },
      body,
    }),
    endpoint,
  );

describe("proxy gọi bản test của PVI", () => {
  test("luôn gọi piastest, kể cả khi máy chủ đặt PVI_API_ENV=prod", async () => {
    process.env.PVI_API_ENV = "prod";
    answer('{"Status":"00"}');
    await call("TaoDon_TNCN_HSGV");
    expect(spy.mock.calls.map(([url]) => String(url))).toEqual([
      "https://piastest.pvi.com.vn/API_CP/ManagerApplication/TaoDon_TNCN_HSGV",
    ]);
  });

  test("gửi nguyên văn body, trả nguyên văn phản hồi và mã HTTP của PVI", async () => {
    const body = '{ "b": 1,  "a": "Trần Minh Anh" }';
    answer('{"Status":"-105", "Message":"Sai"}', 418);
    const response = await call("TaoDon_TNCN_HSGV", body);
    expect(spy.mock.calls[0][1]?.body).toBe(body);
    expect(response.status).toBe(418);
    expect(await response.text()).toBe('{"Status":"-105", "Message":"Sai"}');
  });

  test("máy chủ chưa đặt token, token sai, thiếu token đều là 404 và không gọi PVI", async () => {
    for (const token of [null, "", "x", "x".repeat(64)])
      expect((await call("Get_DanhMuc", "{}", token)).status).toBe(404);
    for (const unset of ["", "   "]) {
      process.env.PVI_TEST_PROXY_TOKEN = unset;
      expect((await call("Get_DanhMuc", "{}", unset)).status).toBe(404);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  test("API ngoài danh sách và body quá lớn bị từ chối", async () => {
    for (const endpoint of ["TaoDon_Oto", "../Get_DanhMuc", "constructor"])
      expect((await call(endpoint)).status).toBe(404);
    expect((await call("Get_DanhMuc", "đ".repeat(40_000))).status).toBe(413);
    expect(spy).not.toHaveBeenCalled();
  });

  test("không gọi được PVI là 502: máy gọi coi là không rõ kết quả", async () => {
    spy.mockImplementation((async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch);
    expect((await call("TaoDon_TNCN_HSGV")).status).toBe(502);
  });

  test("log không có body và token", async () => {
    answer('{"Status":"00"}');
    await call("TaoDon_TNCN_HSGV", '{"Sign":"chu-ky"}');
    const lines = JSON.stringify(log.mock.calls);
    expect(lines).toContain("TaoDon_TNCN_HSGV");
    expect(lines).not.toContain("chu-ky");
    expect(lines).not.toContain(TOKEN);
  });
});

describe("máy cá nhân gọi qua proxy", () => {
  const url = "https://admin.example.com/api/admin/pvi-test";
  const setEnv = (env: string) =>
    Object.assign(process.env, {
      PVI_API_ENV: env,
      PVI_API_CPID: "CP",
      PVI_API_KEY: "KEY",
      PVI_API_CERTIFICATE_EMAIL: "gcn@example.com",
      PVI_TEST_PROXY_URL: `${url}/`,
    });

  test("bản test có địa chỉ proxy thì gọi proxy kèm token", async () => {
    setEnv("test");
    answer('{"Status":"00"}');
    await pviRequest(readPviConfig()!, "Get_DanhMuc", {});
    const [target, init] = spy.mock.calls[0];
    expect(String(target)).toBe(`${url}/Get_DanhMuc`);
    expect(new Headers(init?.headers).get("x-pvi-proxy-token")).toBe(TOKEN);
  });

  test("bản thật bỏ qua proxy và không gửi token", async () => {
    setEnv("prod");
    answer('{"Status":"00"}');
    const config = readPviConfig()!;
    expect(pviBase(config)).toBe("https://apiwebview.pvi.com.vn/ManagerApplication");
    await pviRequest(config, "Get_DanhMuc", {});
    expect(new Headers(spy.mock.calls[0][1]?.headers).has("x-pvi-proxy-token")).toBe(false);
  });

  test("máy chủ chỉ đặt token, không đặt địa chỉ, thì gọi thẳng PVI", () => {
    setEnv("test");
    delete process.env.PVI_TEST_PROXY_URL;
    expect(pviBase(readPviConfig()!)).toBe("https://piastest.pvi.com.vn/API_CP/ManagerApplication");
  });
});
