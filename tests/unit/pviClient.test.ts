import { afterEach, describe, expect, spyOn, test } from "bun:test";
import type { PviConfig } from "../../src/server/pvi/config";
import { PviError, pviRequest } from "../../src/server/pvi/client";

const config: PviConfig = {
  env: "test",
  cpId: "CP",
  key: "KEY",
  certificateEmail: "gcn@example.com",
  timeoutMs: 1000,
  signUppercase: false,
};

const spy = spyOn(globalThis, "fetch");
afterEach(() => void spy.mockReset());
const answer = (body: string, status = 200) =>
  spy.mockImplementation((async () => new Response(body, { status })) as unknown as typeof fetch);
const error = async (): Promise<PviError> => {
  const e: unknown = await pviRequest(config, "TaoDon_XeMay", {}).catch((x: unknown) => x);
  if (!(e instanceof PviError)) throw new Error("phải ném PviError");
  return e;
};

describe("gọi API PVI", () => {
  test('Status "00", số 0 và JSON bọc chuỗi đều là thành công', async () => {
    for (const body of [
      JSON.stringify({ Status: "00", Pr_key: 77 }),
      JSON.stringify({ status: 0, Pr_key: 77 }),
      JSON.stringify(JSON.stringify({ Status: "00", Pr_key: 77 })),
    ]) {
      answer(body);
      expect(await pviRequest(config, "TaoDon_XeMay", {})).toMatchObject({ Pr_key: 77 });
    }
  });

  test("mã lỗi là business, kèm câu của PVI hoặc câu trong bảng mã", async () => {
    answer(JSON.stringify({ Status: "-555", Message: "" }));
    expect(await error()).toMatchObject({
      kind: "business",
      status: "-555",
      message: "Mã giao dịch đã tồn tại",
    });
    answer(JSON.stringify({ Status: "-105", Message: "Sai chữ ký số" }));
    expect(await error()).toMatchObject({ kind: "business", message: "Sai chữ ký số" });
    answer(JSON.stringify({ Status: "", Message: "" }));
    expect((await error()).kind).toBe("business");
  });

  test("mất mạng, HTTP lỗi, phản hồi lạ là ba loại không rõ kết quả", async () => {
    spy.mockImplementation((async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch);
    expect((await error()).kind).toBe("network");
    answer("Bad gateway", 502);
    expect((await error()).kind).toBe("http");
    for (const body of ["<html>", "null", JSON.stringify({ Message: "x" })]) {
      answer(body);
      expect([body, (await error()).kind]).toEqual([body, "malformed"]);
    }
  });

  test("câu lỗi không chứa link: link của PVI mang CpId và chữ ký", async () => {
    answer('{"URL":"https://pvi.test/gcn?CpId=CP&Sign=abc" hỏng');
    const { message } = await error();
    expect(message).toContain("[link]");
    expect(message).not.toContain("Sign=abc");
  });
});
