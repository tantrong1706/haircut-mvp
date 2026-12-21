import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSession, LuckyWheelConfig, SpinResult } from "../services/types";
import { normalizeDegrees } from "../services/wheel";
import { WheelPage } from "./WheelPage";

const mocks = vi.hoisted(() => ({
  getCustomerWheelConfig: vi.fn(),
  spinWheel: vi.fn(),
}));

vi.mock("../services/api", () => ({
  getCustomerWheelConfig: mocks.getCustomerWheelConfig,
  spinWheel: mocks.spinWheel,
}));

vi.mock("../services/monitoring", () => ({
  trackEvent: vi.fn(),
  withMonitoringTrace: vi.fn((_name: string, callback: () => unknown) => callback()),
}));

const config: LuckyWheelConfig = {
  configVersion: 3,
  requiredPoints: 5,
  rewardValidityDays: 30,
  deductPointsAfterSpin: true,
  slots: Array.from({ length: 6 }, (_, index) => ({
    slotId: `slot-${index + 1}`,
    label: `Quà ${index + 1}`,
    active: true,
    type: "reward" as const,
    weight: 1,
  })),
};

const session: AppSession = {
  qr: { qrType: "branch", salonId: "salon-a", branchId: "branch-a", mirrorId: "" },
  sessionId: "session-a",
  zaloUserId: "zalo-a",
  customer: { customerId: "customer-a", name: "Khách A", points: 20, allowPhoto: true },
};

function spinResult(selectedIndex: number): SpinResult {
  return {
    rewardId: `reward-${selectedIndex}`,
    rewardName: config.slots[selectedIndex].label,
    rewardCode: `CODE-${selectedIndex}`,
    pointsAfter: 15,
    isWinning: true,
    selectedIndex,
    selectedSlotId: config.slots[selectedIndex].slotId,
    configVersion: config.configVersion,
  };
}

async function finishCurrentSpin() {
  const wheel = await screen.findByTestId("lucky-wheel");
  await waitFor(() => expect(wheel).toHaveClass("animating"));
  fireEvent(wheel, new Event("animationend", { bubbles: true }));
}

describe("WheelPage", () => {
  it("does not advertise default gifts when the salon configuration fails to load", async () => {
    mocks.getCustomerWheelConfig.mockRejectedValueOnce(new Error("Không tải được quà"));
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được quà");
    expect(screen.getByRole("button", { name: "Chưa tải được vòng quay" })).toBeDisabled();
    expect(screen.queryByText("Gội đầu miễn phí")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tải lại" }));
    expect(await screen.findByRole("button", { name: "Quay ngay" })).toBeEnabled();
    expect(mocks.spinWheel).not.toHaveBeenCalled();
  });
  it("keeps the salon's exact prize names and makes the cost explicit without implying a deduction when disabled", async () => {
    const label = "Giảm 100.000đ";
    mocks.getCustomerWheelConfig.mockResolvedValue({
      ...config,
      deductPointsAfterSpin: false,
      slots: [
        { ...config.slots[0], label },
        { ...config.slots[1], label: "Gội đầu dưỡng sinh" },
        { ...config.slots[2], active: false },
      ],
    });
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);
    const button = await screen.findByRole("button", { name: "Quay ngay" });
    expect(button).toHaveAccessibleDescription(/không trừ điểm/i);
    const dial = within(screen.getByTestId("lucky-wheel"));
    expect(dial.getByText(label)).toBeVisible();
    expect(dial.getByText("Gội đầu dưỡng sinh")).toBeVisible();
    expect(dial.queryByText("Quà 3")).toBeNull();
    expect(screen.queryByText("-10%")).toBeNull();
  });
  it("shows a precise balance and keeps an unaffordable spin locked", async () => {
    render(
      <WheelPage
        session={{ ...session, customer: { ...session.customer, points: 3 } }}
        onSessionChange={vi.fn()}
      />,
    );
    const locked = await screen.findByRole("button", { name: "Cần thêm 2 điểm" });
    expect(locked).toBeDisabled();
    expect(locked).toHaveAccessibleDescription(/5 điểm/);
    expect(mocks.spinWheel).not.toHaveBeenCalled();
  });
  it("announces a non-winning spin without displaying a gift link", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    mocks.spinWheel.mockResolvedValue({
      ...spinResult(4),
      rewardName: "Hẹn lần sau",
      rewardCode: "",
      isWinning: false,
    });
    render(<WheelPage session={session} onSessionChange={vi.fn()} onOpenRewards={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Quay ngay" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Hẹn lần sau");
    expect(screen.queryByRole("button", { name: "Xem quà của tôi" })).toBeNull();
  });
  it("does not publish an old spin response after leaving the wheel", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    let finish!: (value: SpinResult) => void;
    const pending = new Promise<SpinResult>((resolve) => {
      finish = resolve;
    });
    mocks.spinWheel.mockReturnValue(pending);
    const onSessionChange = vi.fn();
    const view = render(<WheelPage session={session} onSessionChange={onSessionChange} />);
    await userEvent.click(await screen.findByRole("button", { name: "Quay ngay" }));
    view.unmount();
    await act(async () => {
      finish(spinResult(1));
      await pending;
    });
    expect(onSessionChange).not.toHaveBeenCalled();
  });

  it("cancels the animation timer when the wheel unmounts", async () => {
    mocks.spinWheel.mockResolvedValue(spinResult(1));
    const clearTimer = vi.spyOn(window, "clearTimeout");
    const onSessionChange = vi.fn();
    const view = render(<WheelPage session={session} onSessionChange={onSessionChange} />);
    await userEvent.click(await screen.findByRole("button", { name: "Quay ngay" }));
    await waitFor(() => expect(screen.getByTestId("lucky-wheel")).toHaveClass("animating"));
    clearTimer.mockClear();
    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(clearTimer).toHaveBeenCalled();
    expect(onSessionChange).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
    mocks.getCustomerWheelConfig.mockResolvedValue(config);
  });

  it.each([0, 1, 2, 3, 4, 5])(
    "dừng đúng giữa ô backend trả về ở index %s",
    async (selectedIndex) => {
      const user = userEvent.setup();
      mocks.spinWheel.mockResolvedValue(spinResult(selectedIndex));
      render(<WheelPage session={session} onSessionChange={vi.fn()} />);

      await user.click(await screen.findByRole("button", { name: "Quay ngay" }));
      const wheel = await screen.findByTestId("lucky-wheel");
      await finishCurrentSpin();

      await waitFor(() => expect(document.querySelector(".reward-result")).toBeInTheDocument());
      expect(
        within(document.querySelector(".reward-result")!).getByText(
          config.slots[selectedIndex].label,
        ),
      ).toBeInTheDocument();
      const finalRotation = Number(wheel.getAttribute("data-rotation"));
      const selectedCenter = selectedIndex * 60 + 30;
      expect(normalizeDegrees(selectedCenter + finalRotation)).toBeCloseTo(0, 8);
      expect(wheel.style.getPropertyValue("--wheel-label-counter")).toBe(`${-finalRotation}deg`);
      expect(document.querySelector(".wheel-label")?.getAttribute("style")).toContain(
        "rotate(var(--wheel-label-counter))",
      );
    },
  );

  it("fail closed và tải lại config khi response không khớp selectedSlotId", async () => {
    const user = userEvent.setup();
    mocks.spinWheel.mockResolvedValue({ ...spinResult(2), selectedSlotId: "slot-khac" });
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));

    await waitFor(() =>
      expect(screen.getByText("Vòng quay vừa được cập nhật. Vui lòng quay lại.")).toBeVisible(),
    );
    expect(mocks.getCustomerWheelConfig).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".reward-result")).not.toBeInTheDocument();
  });

  it("reduced motion dừng ngay đúng slot backend chọn", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    mocks.spinWheel.mockResolvedValue(spinResult(3));
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));

    await waitFor(() => expect(document.querySelector(".reward-result")).toBeInTheDocument());
    const rotation = Number(screen.getByTestId("lucky-wheel").getAttribute("data-rotation"));
    expect(normalizeDegrees(3 * 60 + 30 + rotation)).toBeCloseTo(0, 8);
  });

  it("khóa double click và disable nút cho tới khi animation kết thúc", async () => {
    const user = userEvent.setup();
    let resolveSpin!: (result: SpinResult) => void;
    mocks.spinWheel.mockReturnValue(
      new Promise<SpinResult>((resolve) => {
        resolveSpin = resolve;
      }),
    );
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);

    const button = await screen.findByRole("button", { name: "Quay ngay" });
    await Promise.all([user.click(button), user.click(button)]);

    expect(mocks.spinWheel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Đang quay..." })).toBeDisabled();

    resolveSpin(spinResult(2));
    await finishCurrentSpin();
    await waitFor(() => expect(screen.getByRole("button", { name: "Quay ngay" })).toBeEnabled());
  });

  it("giữ góc liên tục qua nhiều lượt quay", async () => {
    const user = userEvent.setup();
    mocks.spinWheel.mockResolvedValueOnce(spinResult(1)).mockResolvedValueOnce(spinResult(4));
    render(<WheelPage session={session} onSessionChange={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));
    await finishCurrentSpin();
    const wheel = screen.getByTestId("lucky-wheel");
    const firstRotation = Number(wheel.getAttribute("data-rotation"));

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));
    await finishCurrentSpin();
    const secondRotation = Number(wheel.getAttribute("data-rotation"));

    expect(mocks.spinWheel).toHaveBeenCalledTimes(2);
    expect(secondRotation).toBeGreaterThan(firstRotation);
    expect(normalizeDegrees(4 * 60 + 30 + secondRotation)).toBeCloseTo(0, 8);
  });

  it("xóa kết quả lượt cũ khi chuyển sang phiên khách khác", async () => {
    const user = userEvent.setup();
    mocks.spinWheel.mockResolvedValue(spinResult(1));
    const view = render(<WheelPage session={session} onSessionChange={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));
    await finishCurrentSpin();
    await waitFor(() => expect(document.querySelector(".reward-result")).toBeInTheDocument());
    expect(
      within(document.querySelector(".reward-result")!).getByText(config.slots[1].label),
    ).toBeInTheDocument();

    view.rerender(
      <WheelPage
        session={{
          ...session,
          sessionId: "session-b",
          customer: { ...session.customer, customerId: "customer-b", name: "Khách B" },
        }}
        onSessionChange={vi.fn()}
      />,
    );

    await waitFor(() => expect(document.querySelector(".reward-result")).not.toBeInTheDocument());
  });

  it("đưa khách đến danh sách quà sau khi quay trúng", async () => {
    const user = userEvent.setup();
    const onOpenRewards = vi.fn();
    mocks.spinWheel.mockResolvedValue(spinResult(2));
    const props = { session, onSessionChange: vi.fn(), onOpenRewards } as Parameters<
      typeof WheelPage
    >[0] & { onOpenRewards: () => void };
    render(<WheelPage {...props} />);

    const rewardNavigation = screen.getByRole("navigation", { name: "Quà và vòng quay" });
    expect(within(rewardNavigation).getByRole("button", { name: "Vòng quay" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(rewardNavigation).getByRole("button", { name: "Mã quà" })).toBeEnabled();

    await user.click(await screen.findByRole("button", { name: "Quay ngay" }));
    await finishCurrentSpin();
    await user.click(await screen.findByRole("button", { name: "Xem quà của tôi" }));

    expect(onOpenRewards).toHaveBeenCalledTimes(1);
  });
});
