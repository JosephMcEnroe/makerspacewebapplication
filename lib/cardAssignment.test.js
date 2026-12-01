import { beforeEach, describe, expect, it, vi } from "vitest";
import { membershipRepositry } from "@/Data_Access_Layer/MembershipRepository";
import { getPool, query } from "@/lib/db";
import recordTap from "@/pages/api/rfid/enrollment/taps";

vi.mock("@/lib/db", () => ({ getPool: vi.fn(), query: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("MAKERSPACE_API_KEY", "reader-test-key");
});

describe("card assignment", () => {
  it("records a normalized reader tap without looking up a member", async () => {
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    await recordTap({
      method: "POST",
      headers: { authorization: "Bearer reader-test-key" },
      body: { card_id: " 001ABC " },
    }, res);
    expect(query).toHaveBeenCalledExactlyOnceWith(
      "INSERT INTO public.card_assignment_taps (card_id) VALUES ($1)", ["001abc"],
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("rejects a tap without the reader key", async () => {
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    await recordTap({ method: "POST", headers: {}, body: { card_id: "abc" } }, res);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("commits the claim and membership update together", async () => {
    const membership = { rfid_id: "abc" };
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [{ card_id: "abc" }] })
        .mockResolvedValueOnce({ rows: [membership] }),
      release: vi.fn(),
    };
    getPool.mockReturnValue({ connect: async () => client });

    await expect(new membershipRepositry().assignRfidFromTap(1, "2")).resolves.toEqual(membership);
    expect(client.query).toHaveBeenNthCalledWith(1, "BEGIN");
    expect(client.query).toHaveBeenNthCalledWith(2, expect.stringContaining("claimed_at IS NULL"), ["2"]);
    expect(client.query).toHaveBeenNthCalledWith(3, expect.stringContaining("UPDATE public.membership"), [1, "abc"]);
    expect(client.query).toHaveBeenLastCalledWith("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("rolls back the claim when another assignment wins", async () => {
    const conflict = Object.assign(new Error("Duplicate card"), { code: "23505" });
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [{ card_id: "abc" }] })
        .mockRejectedValueOnce(conflict),
      release: vi.fn(),
    };
    getPool.mockReturnValue({ connect: async () => client });

    await expect(new membershipRepositry().assignRfidFromTap(1, "2")).rejects.toBe(conflict);
    expect(client.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(client.release).toHaveBeenCalledOnce();
  });
});
