import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SalonFreeWheel } from "./SalonFreeWheel";
import { matchingCustomerSuffix, salonCustomerName, salonPhoneLabel } from "./customerLabel";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const api = vi.hoisted(() => ({ searchSalonCustomers: vi.fn(), previewSalonWheel: vi.fn() }));
vi.mock("../../services/operations", () => api);
const page = {
  customers: [
    { id: "a", name: "An", phoneLast3: "007", points: 3 },
    { id: "b", name: "Bình", phoneLast3: "007", points: 5 },
  ],
  nextCursor: null,
};
const state = {
  points: 5,
  requiredPoints: 5,
  selectedSlotId: null,
  configVersion: 3,
  slots: [
    { slotId: "1", label: "Gội đầu" },
    { slotId: "2", label: "Tặng sáp" },
  ],
};
function lookup(term = "007") {
  const field = screen.getByRole("textbox", { name: "Số điện thoại hoặc tên khách" });
  fireEvent.change(field, { target: { value: term } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm khách quay" }));
}
async function select() {
  api.searchSalonCustomers.mockResolvedValueOnce(page);
  api.previewSalonWheel.mockResolvedValueOnce(state);
  render(<SalonFreeWheel salonId="salon" branchId="branch" />);
  lookup();
  fireEvent.click(await screen.findByRole("button", { name: /Bình/ }));
  await screen.findByText("Đủ điểm để quay.");
  return screen.getByRole("button", { name: "Quay ngay" });
}
describe("salon free wheel", () => {
  it("does not choose for a shared suffix and blocks insufficient points", async () => {
    api.searchSalonCustomers.mockResolvedValueOnce(page);
    api.previewSalonWheel.mockResolvedValueOnce({ ...state, points: 3 });
    render(<SalonFreeWheel salonId="salon" branchId="branch" />);
    const spin = screen.getByRole("button", { name: "Quay ngay" });
    expect(spin).toBeDisabled();
    lookup();
    expect(await screen.findByText(/Có nhiều khách/)).toBeVisible();
    expect(api.previewSalonWheel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /An/ }));
    expect(await screen.findByText("Còn thiếu 2 điểm.")).toBeVisible();
    expect(spin).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Đổi khách" }));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(api.previewSalonWheel).toHaveBeenCalledTimes(1);
  });
  it("checks current balance on every spin and only reveals the server's chosen slot", async () => {
    const spin = await select();
    api.previewSalonWheel.mockResolvedValueOnce({ ...state, selectedSlotId: "2" });
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(spin);
      fireEvent.click(spin);
    });
    expect(api.previewSalonWheel).toHaveBeenCalledTimes(2);
    expect(api.previewSalonWheel).toHaveBeenLastCalledWith({
      salonId: "salon",
      branchId: "branch",
      customerId: "b",
      spin: true,
      configVersion: 3,
    });
    expect(spin).toBeDisabled();
    act(() => vi.advanceTimersByTime(1700));
    expect(screen.getByRole("status")).toHaveTextContent("Quay thử: Tặng sáp");
    api.previewSalonWheel.mockResolvedValueOnce({ ...state, points: 2 });
    await act(async () => {
      fireEvent.click(spin);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Còn thiếu 3 điểm.");
    expect(spin).toBeDisabled();
  });
  it("never spins on stale configuration or a failed check", async () => {
    const spin = await select();
    api.previewSalonWheel.mockResolvedValueOnce({ ...state, configVersion: 4 });
    fireEvent.click(spin);
    expect(await screen.findByRole("alert")).toHaveTextContent("vừa thay đổi");
    api.previewSalonWheel.mockRejectedValueOnce(new Error("Mất kết nối"));
    fireEvent.click(spin);
    expect(await screen.findByRole("alert")).toHaveTextContent("Mất kết nối");
    expect(spin).toBeDisabled();
    expect(screen.queryByText(/Quay thử:/)).toBeNull();
  });
  it("keeps short numbers disabled, accepts a name, ignores an outdated response and paginates", async () => {
    let resolve!: (response: typeof page) => void;
    api.searchSalonCustomers
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        }),
      )
      .mockResolvedValueOnce({ customers: [page.customers[0]], nextCursor: "a" })
      .mockResolvedValueOnce({ customers: [page.customers[1]], nextCursor: null });
    render(<SalonFreeWheel salonId="salon" />);
    lookup("12");
    expect(api.searchSalonCustomers).not.toHaveBeenCalled();
    lookup("Bình");
    expect(api.searchSalonCustomers).toHaveBeenCalledWith(
      expect.objectContaining({ term: "Bình", wheelLookup: true }),
    );
    lookup("007");
    fireEvent.click(await screen.findByText("Xem thêm khách"));
    await screen.findByRole("button", { name: /Bình/ });
    await act(async () => resolve({ customers: [], nextCursor: null }));
    expect(screen.getByRole("button", { name: /An/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Bình/ })).toBeVisible();
    expect(api.searchSalonCustomers).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: "a" }),
    );
  });
  it("prevents unauthorized staff lookup", () => {
    render(<SalonFreeWheel salonId="salon" canLookup={false} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Quay ngay" })).toBeDisabled();
  });
  it("does not retain customer choice on failed lookup or missing results", async () => {
    api.searchSalonCustomers
      .mockRejectedValueOnce(new Error("Thử lại"))
      .mockResolvedValueOnce({ customers: [], nextCursor: null })
      .mockResolvedValueOnce(page);
    render(<SalonFreeWheel salonId="salon" />);
    lookup("0900000007");
    expect(await screen.findByRole("alert")).toHaveTextContent("Thử lại");
    lookup("An");
    await screen.findByText("Không tìm thấy khách.");
    lookup("007");
    api.previewSalonWheel.mockRejectedValueOnce(new Error("Tạm dừng"));
    fireEvent.click(await screen.findByRole("button", { name: /Bình/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tạm dừng");
    expect(screen.getByRole("button", { name: "Quay ngay" })).toBeDisabled();
  });
});
describe("display and identity are distinct", () => {
  it("masks a generated name and leading zeroes without rewriting the profile", () => {
    const selected = { name: "Khách 9007", phoneLast4: "9007", phone: "0900009007" };
    expect(salonCustomerName(selected)).toBe("Khách 007");
    expect(salonPhoneLabel(selected)).toBe("••• 007");
    expect(salonCustomerName({ ...selected, name: "Lan" })).toBe("Lan");
    expect(salonPhoneLabel(null)).toBe("Chưa có SĐT");
    expect(salonCustomerName(undefined)).toBe("Khách hàng");
    expect(matchingCustomerSuffix(selected, "007")).toBe("9007");
    expect(matchingCustomerSuffix(selected, "008")).toBeUndefined();
    expect(matchingCustomerSuffix(selected, "9007")).toBeUndefined();
    expect(matchingCustomerSuffix({ phoneLast4: "007" }, "007")).toBeUndefined();
    expect(matchingCustomerSuffix(undefined, "007")).toBeUndefined();
  });
});
