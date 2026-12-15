import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SalonFreeWheel } from "./SalonFreeWheel";
import { matchingCustomerSuffix, salonCustomerName, salonPhoneLabel } from "./customerLabel";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("salon free wheel", () => {
  it("allows repeat spins without calling a reward endpoint", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.2);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const view = render(<SalonFreeWheel />);
    const spin = screen.getByRole("button", { name: "Quay ngay" });
    expect(screen.getByText("Không trừ điểm hay phát quà.")).toBeVisible();
    fireEvent.click(spin);
    expect(spin).toBeDisabled();
    act(() => vi.advanceTimersByTime(1700));
    expect(screen.getByText("Ô 2")).toBeVisible();
    expect(screen.getByText("Bứt phá")).toBeVisible();
    fireEvent.click(spin);
    expect(screen.queryByText("Ô 2")).not.toBeInTheDocument();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("announces the last sector without a delay for reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    render(<SalonFreeWheel />);
    fireEvent.click(screen.getByRole("button", { name: "Quay ngay" }));
    expect(screen.getByText("Ô 6")).toBeVisible();
    expect(screen.getByText("Phong cách")).toBeVisible();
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
