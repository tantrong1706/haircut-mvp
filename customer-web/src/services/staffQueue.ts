import { callFunction } from "./firebase";
import type { StaffSession } from "./operations";

const updates = new EventTarget();

export function refreshStaffQueue() {
  updates.dispatchEvent(new Event("refresh"));
}

// Only fetch the server projection while the tab is visible. No raw session
// snapshot may enter the staff browser, even for sessions created by old clients.
export function listenStaffQueue(
  salonId: string,
  branchId: string,
  next: (rows: StaffSession[]) => void,
  onError: (message: string) => void,
) {
  let stopped = false;
  let loading = false;
  let dirty = false;
  let timer: number | undefined;
  let failures = 0;
  async function load() {
    if (stopped || document.hidden) return;
    if (loading) {
      dirty = true;
      return;
    }
    window.clearTimeout(timer);
    loading = true;
    try {
      const result = await callFunction<
        { salonId: string; branchId: string },
        { sessions: StaffSession[] }
      >("listStaffActiveSessions", { salonId, branchId });
      if (!stopped && !dirty) {
        failures = 0;
        next(result.sessions);
      }
    } catch {
      if (!stopped) {
        failures = Math.min(3, failures + 1);
        next([]);
        onError("Chưa tải được lượt chờ của chi nhánh. Hệ thống sẽ tự thử lại.");
      }
    } finally {
      loading = false;
      if (!stopped && !document.hidden) {
        timer = window.setTimeout(refresh, dirty ? 0 : 10_000 * 2 ** failures);
      }
      dirty = false;
    }
  }
  function refresh() {
    void load();
  }
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  updates.addEventListener("refresh", refresh);
  refresh();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
    updates.removeEventListener("refresh", refresh);
  };
}
