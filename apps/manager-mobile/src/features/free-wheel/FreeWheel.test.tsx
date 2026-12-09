import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManagerLayout } from "../../layouts/ManagerLayout";
import type { AppUser } from "../../services/managerApi";
import {
  FREE_WHEEL_SPIN_MS,
  freeWheelStorageKey,
  getWheelSpin,
  readWheelOptions,
  validateWheelOptions,
  wheelSliceCenter,
} from "./freeWheel";

const staff: AppUser = {
  uid: "staff-a",
  role: "staff",
  salonId: "salon-a",
  name: "Nhân viên",
  avatarUrl: "",
  isActive: true,
};

const owner: AppUser = { ...staff, uid: "owner-a", name: "Chủ salon", role: "owner" };

function home(user: AppUser, offHome = false, hideFreeWheel = false) {
  return (
    <StrictMode>
      <ManagerLayout
        user={user}
        salonName="Salon mẫu"
        activeOwnerTab={offHome ? "customers" : "today"}
        activeStaffTab={offHome ? "active" : "queue"}
        hideFreeWheel={hideFreeWheel}
      >
        <h1>Công việc salon</h1>
      </ManagerLayout>
    </StrictMode>
  );
}

function openWheel() {
  fireEvent.click(screen.getByRole("button", { name: "Quay ngay" }));
  return within(screen.getByRole("dialog", { name: "Vòng quay tự do" }));
}

function saveList(dialog: ReturnType<typeof within>, list: string) {
  fireEvent.change(dialog.getByRole("textbox", { name: "Danh sách lựa chọn" }), {
    target: { value: list },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Lưu danh sách" }));
}

beforeEach(() => {
  window.localStorage.clear();
  // The DOM test environment does not provide native modal focus/inert behavior.
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        },
      },
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Vòng quay tự do trong Manager", () => {
  it.each([owner, staff])("hiển thị ngay đầu màn hình $role và mở được", (user) => {
    render(home(user));
    const main = screen.getByRole("main");
    expect(main.firstElementChild).toHaveAccessibleName("Vòng quay tự do");

    const opener = screen.getByRole("button", { name: "Quay ngay" });
    opener.focus();
    const dialog = openWheel();
    expect(dialog.getByRole("textbox")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Về trang chủ" })).toHaveFocus();
    fireEvent.click(dialog.getByRole("button", { name: "Về trang chủ" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("không chen vào tab khác hoặc ca đang xem chi tiết", () => {
    const { rerender } = render(home(owner));
    rerender(home(owner, true));
    expect(screen.queryByRole("button", { name: "Quay ngay" })).not.toBeInTheDocument();
    rerender(home(staff, true));
    expect(screen.queryByRole("button", { name: "Quay ngay" })).not.toBeInTheDocument();
    rerender(home(staff, false, true));
    expect(screen.queryByRole("button", { name: "Quay ngay" })).not.toBeInTheDocument();
  });

  it("kiểm tra danh sách, quay, quay lại và lưu dữ liệu riêng theo salon/tài khoản", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.45);
    const { rerender } = render(home(owner));
    let dialog = openWheel();
    saveList(dialog, "An");
    expect(dialog.getByRole("alert")).toHaveTextContent("Nhập từ 2 đến 16");
    saveList(dialog, "An\nan");
    expect(dialog.getByRole("alert")).toHaveTextContent("phải khác nhau");
    saveList(dialog, "  An \n Bình\nHuy");

    fireEvent.click(dialog.getByRole("button", { name: "Quay" }));
    expect(dialog.getByRole("button", { name: "Quay" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Sửa danh sách" })).toBeDisabled();
    expect(dialog.getByRole("status")).toHaveTextContent("Đang quay");
    act(() => vi.advanceTimersByTime(FREE_WHEEL_SPIN_MS));
    expect(dialog.getByRole("status")).toHaveTextContent("Kết quả: Bình");
    fireEvent.click(dialog.getByRole("button", { name: "Quay lại" }));
    act(() => vi.advanceTimersByTime(FREE_WHEEL_SPIN_MS));
    expect(dialog.getByRole("status")).toHaveTextContent("Kết quả: Bình");

    fireEvent.click(dialog.getByRole("button", { name: "Về trang chủ" }));
    dialog = openWheel();
    fireEvent.click(dialog.getByRole("button", { name: "Sửa danh sách" }));
    expect(dialog.getByRole("textbox")).toHaveValue("An\nBình\nHuy");

    rerender(home(staff));
    expect(openWheel().getByRole("textbox")).toHaveValue("");
    rerender(home({ ...owner, salonId: "salon-b" }));
    expect(openWheel().getByRole("textbox")).toHaveValue("");
    rerender(home(owner));
    expect(openWheel().getByRole("button", { name: "Quay" })).toBeEnabled();
  });

  it("hoạt động khi lưu cục bộ gặp lỗi, và không bắt buộc phải xem animation", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    render(home(staff));
    const dialog = openWheel();
    saveList(dialog, "An\nBình");
    expect(dialog.getByText(/Danh sách chỉ giữ trong phiên này/)).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Quay" }));
    expect(dialog.getByText("Bình", { selector: "strong" })).toBeVisible();
  });

  it("đóng bằng cancel trong khi quay mà không để kết quả cũ ở lần mở sau", () => {
    vi.useFakeTimers();
    render(home(staff));
    const dialog = openWheel();
    saveList(dialog, "An\nBình");
    fireEvent.click(dialog.getByRole("button", { name: "Quay" }));
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    act(() => vi.advanceTimersByTime(FREE_WHEEL_SPIN_MS));
    expect(openWheel().getByRole("status")).toHaveTextContent("2 lựa chọn");
  });
});

describe("Dữ liệu và góc dừng", () => {
  it("cân bằng xác suất và đặt mũi tên giữa ô kết quả qua nhiều lượt", () => {
    for (let count = 2; count <= 16; count++) {
      let rotation = 0;
      for (let index = 0; index < count; index++) {
        const next = getWheelSpin(rotation, count, () => (index + 0.5) / count);
        expect(next.index).toBe(index);
        expect(next.rotation - rotation).toBeGreaterThanOrEqual(1440);
        expect((next.rotation + wheelSliceCenter(index, count)) / 360).toBeCloseTo(
          Math.round((next.rotation + wheelSliceCenter(index, count)) / 360),
        );
        rotation = next.rotation;
      }
    }
  });

  it("chuẩn hóa Unicode và từ chối dữ liệu đã lưu bị hỏng", () => {
    expect(validateWheelOptions("Bình\nBi\u0300nh")).toHaveProperty("error");
    const key = freeWheelStorageKey("salon-a", "staff-a");
    window.localStorage.setItem(key, '["An","Bình\\nHuy"]');
    expect(readWheelOptions(key)).toEqual([]);
  });
});
