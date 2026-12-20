import { afterEach, expect, it, vi } from "vitest";
import { listenStaffQueue, refreshStaffQueue } from "./staffQueue";
const call = vi.hoisted(() => vi.fn());
vi.mock("./firebase", () => ({ callFunction: call }));
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
it("requests only the assigned queue and discards obsolete responses after leaving", async () => {
  vi.useFakeTimers();
  const next = vi.fn(),
    fail = vi.fn();
  call.mockResolvedValueOnce({ sessions: [{ id: "one", customer: { phoneLast3: "007" } }] });
  const stop = listenStaffQueue("salon", "branch", next, fail);
  await vi.advanceTimersByTimeAsync(0);
  expect(call).toHaveBeenCalledWith("listStaffActiveSessions", {
    salonId: "salon",
    branchId: "branch",
  });
  expect(next).toHaveBeenCalledWith([{ id: "one", customer: { phoneLast3: "007" } }]);
  call.mockResolvedValueOnce({ sessions: [{ id: "stale" }] });
  refreshStaffQueue();
  stop();
  await vi.advanceTimersByTimeAsync(45000);
  expect(next).toHaveBeenCalledTimes(1);
  expect(call).toHaveBeenCalledTimes(2);
});
it("clears records on permission error and never echoes provider or customer data", async () => {
  vi.useFakeTimers();
  const next = vi.fn(),
    fail = vi.fn();
  call.mockRejectedValueOnce(new Error("unfiltered provider details 0900000111"));
  const stop = listenStaffQueue("salon", "branch", next, fail);
  await vi.advanceTimersByTimeAsync(0);
  expect(next).toHaveBeenCalledWith([]);
  expect(fail).toHaveBeenCalledWith(expect.stringMatching(/chi nhánh/));
  expect(JSON.stringify(fail.mock.calls)).not.toContain("0900000111");
  stop();
});
