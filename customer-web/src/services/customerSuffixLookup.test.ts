import { describe, expect, it, vi } from "vitest";
import { searchSalonCustomers } from "./operations";
const call = vi.hoisted(() => vi.fn());
vi.mock("./firebase", () => ({
  callFunction: call,
  isFirebaseConfigured: () => true,
  getFirebaseDb: () => null,
  getFirebaseAuth: () => null,
}));
describe("salon customer search", () => {
  it("keeps leading zeroes and the selected branch", async () => {
    const input = {
      salonId: "salon",
      branchId: "branch",
      term: "007",
      pageSize: 10,
      cursor: "next",
    };
    await searchSalonCustomers(input);
    expect(call).toHaveBeenCalledWith("searchSalonCustomers", input);
  });
  it.each(["12", "1234", "0900000000"])("does not send %s as a phone query", async (term) => {
    call.mockClear();
    await expect(searchSalonCustomers({ salonId: "salon", term })).rejects.toThrow(/3 số cuối/);
    expect(call).not.toHaveBeenCalled();
  });
});
