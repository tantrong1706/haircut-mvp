import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUser } from "../services/auth";
import type { PointRequest } from "../services/operations";
import { defaultLuckyWheelConfig } from "../services/types";
import { OwnerPage } from "./OwnerPage";

vi.mock("qrcode", () => ({
  default: { toDataURL: async () => "data:image/png;base64,fixture" },
}));

const mocks = vi.hoisted(() => ({
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  overview: vi.fn(),
  branches: vi.fn(),
  profile: vi.fn(),
  updateProfile: vi.fn(),
  wheel: vi.fn(),
  saveWheel: vi.fn(),
  saveNote: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  savePhotos: vi.fn(),
  directory: vi.fn(),
  adjustPoints: vi.fn(),
  searchCustomers: vi.fn(),
  listGifts: vi.fn(),
  previewSpin: vi.fn(),
  counterSpin: vi.fn(),
}));
vi.mock("../services/operations", () => ({
  listenPendingPointRequests: mocks.subscribe,
  getOwnerOverview: mocks.overview,
  getBranchQrSettings: mocks.branches,
  getSalonProfile: mocks.profile,
  updateSalonProfile: mocks.updateProfile,
  searchSalonCustomers: mocks.searchCustomers,
  previewSalonWheel: mocks.previewSpin,
  spinSalonWheel: mocks.counterSpin,
  getLuckyWheelConfig: mocks.wheel,
  saveLuckyWheelConfig: mocks.saveWheel,
  approvePointRequest: mocks.approve,
  rejectPointRequest: mocks.reject,
  updatePendingPointRequestPhotos: mocks.savePhotos,
  formatDateTime: (ms: number | null) => (ms ? "Ngày mẫu" : ""),
  listenStaffProfiles: () => () => undefined,
}));
vi.mock("../services/ownerWorkspace", () => ({
  savePendingVisitNote: mocks.saveNote,
  listSalonCustomerDirectory: mocks.directory,
}));
vi.mock("../services/customerPointAdjustment", () => ({
  adjustSalonCustomerPoints: mocks.adjustPoints,
}));
vi.mock("../services/customerRewardRedemption", () => ({
  listRedeemableCustomerRewards: mocks.listGifts,
  redeemCustomerReward: vi.fn(),
}));
vi.mock("../services/auth", () => ({
  updateOwnerAvatar: vi.fn(),
  uploadOwnerAvatarFile: vi.fn(),
}));
vi.mock("../services/customerPhotos", () => ({
  MAX_HAIRCUT_PHOTOS: 3,
  uploadHaircutPhoto: mocks.upload,
  deleteHaircutPhoto: mocks.remove,
}));
vi.mock("../services/salonBranding", () => ({
  removeSalonAvatar: vi.fn(),
  uploadSalonAvatarFile: vi.fn(),
}));
vi.mock("../services/monitoring", () => ({
  trackEvent: vi.fn(),
  withMonitoringTrace: (_name: string, operation: () => unknown) => operation(),
}));
vi.mock("../components/AccountDeletionPanel", () => ({ AccountDeletionPanel: () => null }));
vi.mock("../components/RedeemRewardPanel", () => ({ RedeemRewardPanel: () => null }));

const owner: AppUser = {
  uid: "owner-fixture",
  salonId: " salon-fixture ",
  name: "Chủ mẫu",
  avatarUrl: "",
  role: "owner",
  isActive: true,
};
const branches = ["one", "two"].map((id) => ({
  id,
  salonId: "salon-fixture",
  name: `Chi nhánh ${id}`,
  address: "",
  phone: "",
  qrUrl: "https://example.invalid/qr",
  isActive: true,
}));
const request: PointRequest = {
  id: "request-fixture",
  salonId: "salon-fixture",
  branchId: "one",
  branchName: "Chi nhánh one",
  sessionId: "session-fixture",
  customerId: "customer-fixture",
  staffName: "Thợ mẫu",
  note: "Giữ form",
  photoUrls: [],
  photoPaths: [],
  pointsAdded: 2,
  status: "pending",
  createdAtMs: 1,
  customer: {
    id: "customer-fixture",
    name: "Khách mẫu",
    phoneLast4: "5678",
    points: 7,
    allowPhoto: true,
  },
};

async function openPage() {
  const view = render(<OwnerPage currentUser={owner} />);
  await screen.findByRole("heading", { name: "Salon mẫu" });
  await screen.findByRole("region", { name: "Vòng quay tự do" });
  return view;
}
async function openTab(name: string) {
  await userEvent.setup().click(
    within(screen.getByRole("navigation", { name: "Chọn mục quản lý" })).getByRole("button", {
      name,
    }),
  );
}

describe("OwnerPage behavior before extraction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.directory.mockResolvedValue({ customers: [], nextCursor: null, totalCount: 0 });
    mocks.subscribe.mockImplementation((_salon, _branch, next) => {
      next(structuredClone([request]));
      return mocks.unsubscribe;
    });
    mocks.overview.mockResolvedValue({
      customersToday: 3,
      customers7Days: 8,
      customers30Days: 20,
      pendingRequests: 1,
      pointsApprovedToday: 2,
      spinsToday: 4,
      unusedRewards: 5,
      inactiveCustomers: [],
    });
    mocks.branches.mockResolvedValue({ branches });
    mocks.profile.mockResolvedValue({
      id: "salon-fixture",
      name: "Salon mẫu",
      address: "",
      phone: "",
      pointPerVisit: 2,
      freeCustomerLimit: 50,
    });
    mocks.wheel.mockResolvedValue(structuredClone(defaultLuckyWheelConfig));
    mocks.saveWheel.mockResolvedValue({ ok: true, configVersion: 9 });
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = vi.fn(() => "blob:fixture");
        static revokeObjectURL = vi.fn();
      },
    );
  });

  it("keeps only the free wheel in overview and opens reports from approvals", async () => {
    await openPage();
    const user = userEvent.setup();
    const wheel = screen.getByRole("region", { name: "Vòng quay tự do" });
    expect(
      within(wheel).getByRole("textbox", { name: "Số điện thoại hoặc tên khách" }),
    ).toBeVisible();
    expect(within(wheel).getByRole("button", { name: "Quay ngay" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Thêm khách trực tiếp" })).toBeNull();
    expect(screen.queryByLabelText("Chi nhánh đang xem")).toBeNull();
    expect(screen.queryByText("Khách hôm nay")).toBeNull();
    expect(screen.queryByRole("region", { name: "Thao tác nhanh" })).toBeNull();
    expect(mocks.overview).not.toHaveBeenCalled();
    await openTab("Duyệt điểm");
    await user.click(screen.getByRole("button", { name: "Báo cáo salon" }));
    expect(await screen.findByText("Khách hôm nay")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Báo cáo salon" }));
    expect(screen.queryByText("Khách hôm nay")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Thêm khách trực tiếp" }));
    expect(screen.getByRole("form", { name: "Tạo lượt khách trực tiếp" })).toBeVisible();
    await openTab("Vòng quay");
    expect(screen.queryByRole("region", { name: "Vòng quay tự do" })).not.toBeInTheDocument();
    expect(mocks.saveWheel).not.toHaveBeenCalled();
  });

  it("loads the report on demand and stops refreshing when returning to the wheel", async () => {
    await openPage();
    const user = userEvent.setup();
    mocks.overview.mockRejectedValueOnce(new Error("Chưa đọc được báo cáo"));
    await openTab("Duyệt điểm");
    await user.click(screen.getByRole("button", { name: "Báo cáo salon" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Chưa đọc được báo cáo");
    await user.click(screen.getByRole("button", { name: "Làm mới" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    const count = mocks.overview.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(mocks.overview.mock.calls.length).toBeGreaterThan(count);
    await openTab("Tổng quan");
    const closed = mocks.overview.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(mocks.overview).toHaveBeenCalledTimes(closed);
  });

  it("lets the owner confirm a manual subtraction with a reason, without changing visit history", async () => {
    mocks.directory.mockResolvedValue({
      customers: [
        {
          id: "fixture-customer",
          name: "Khách mẫu",
          phoneLast4: "1234",
          points: 7,
          detailsLoaded: false,
        },
      ],
      nextCursor: null,
      totalCount: 1,
    });
    mocks.adjustPoints.mockResolvedValue({
      pointsBefore: 7,
      pointsAfter: 5,
      currentPoints: 5,
      alreadyProcessed: false,
    });
    await openPage();
    await openTab("Khách hàng");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Điều chỉnh điểm" }));
    await user.selectOptions(screen.getByLabelText("Thao tác điểm"), "subtract");
    await user.type(screen.getByLabelText("Số điểm điều chỉnh"), "2");
    expect(screen.getByRole("button", { name: "Kiểm tra điều chỉnh" })).toBeDisabled();
    await user.type(screen.getByLabelText("Lý do điều chỉnh"), "Sửa cộng trùng");
    await user.click(screen.getByRole("button", { name: "Kiểm tra điều chỉnh" }));
    expect(mocks.adjustPoints).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Xác nhận điều chỉnh" }));
    expect(mocks.adjustPoints).toHaveBeenCalledWith(
      expect.objectContaining({
        salonId: "salon-fixture",
        customerId: "fixture-customer",
        expectedPoints: 7,
        delta: -2,
        reason: "Sửa cộng trùng",
      }),
    );
    expect(await screen.findByText("5 điểm", { exact: true })).toBeVisible();
  });

  it("reuses a matching completed suffix search to show gifts, but a name search still needs verification", async () => {
    mocks.branches.mockResolvedValue({ branches: [branches[0]] });
    const customer = {
      id: "gift-customer",
      name: "Khách quà",
      phoneLast4: "1234",
      points: 7,
      detailsLoaded: false,
    };
    mocks.searchCustomers.mockResolvedValue({ customers: [customer], nextCursor: null });
    mocks.listGifts.mockResolvedValue({ rewards: [], nextCursor: null });
    await openPage();
    await openTab("Khách hàng");
    const user = userEvent.setup();
    const search = screen.getByRole("textbox", { name: "Tìm khách theo tên hoặc 3 số cuối" });
    await user.type(search, "2 34");
    await user.click(screen.getByRole("button", { name: /^Tìm$/u }));
    await user.click(await screen.findByRole("button", { name: "Xem quà có thể dùng" }));
    expect(await screen.findByText("Không có quà dùng được tại chi nhánh này.")).toBeVisible();
    expect(screen.queryByLabelText("4 số cuối điện thoại để xem quà")).not.toBeInTheDocument();
    expect(mocks.listGifts).toHaveBeenCalledWith({
      salonId: "salon-fixture",
      branchId: "one",
      customerId: "gift-customer",
      phoneLast4: "1234",
    });

    await user.clear(search);
    await user.type(search, "Khách quà");
    await user.click(screen.getByRole("button", { name: /^Tìm$/u }));
    await user.click(await screen.findByRole("button", { name: "Xem quà có thể dùng" }));
    expect(screen.getByLabelText("4 số cuối điện thoại để xem quà")).toBeVisible();
    expect(mocks.listGifts).toHaveBeenCalledTimes(1);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not subscribe or load business data without a salon", () => {
    render(<OwnerPage currentUser={{ ...owner, salonId: " " }} />);
    expect(screen.getByText("Tài khoản chưa có salon")).toBeVisible();
    expect(mocks.subscribe).not.toHaveBeenCalled();
    expect(mocks.overview).not.toHaveBeenCalled();
    expect(mocks.wheel).not.toHaveBeenCalled();
  });

  it("groups salon setup in Settings and links to the existing management forms", async () => {
    await openPage();
    expect(screen.queryByRole("navigation", { name: "Lối tắt quản lý" })).not.toBeInTheDocument();
    await openTab("Cài đặt");
    const user = userEvent.setup();
    const groups = screen.getByRole("navigation", { name: "Nhóm cài đặt" });
    const information = within(groups).getByRole("button", { name: "Thông tin salon" });
    const operationsGroup = within(groups).getByRole("button", { name: "Vận hành" });
    const account = within(groups).getByRole("button", { name: "Tài khoản & dữ liệu" });
    expect(within(groups).getAllByRole("button")).toHaveLength(3);
    for (const group of [information, operationsGroup, account]) {
      expect(group).toHaveAttribute("aria-expanded", "false");
    }
    expect(screen.queryByRole("textbox", { name: "Tên hiển thị" })).not.toBeInTheDocument();
    await user.click(information);
    expect(screen.getByRole("region", { name: "Hồ sơ salon" })).toBeVisible();
    const name = screen.getByRole("textbox", { name: "Tên hiển thị" });
    await user.clear(name);
    await user.type(name, "Salon chưa lưu");
    await user.click(account);
    expect(screen.getByRole("region", { name: "Tài khoản chủ salon" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Quản lý yêu cầu xóa salon" })).toHaveAttribute(
      "href",
      "/delete-account/manage",
    );
    expect(screen.queryByLabelText("Mật khẩu hiện tại")).not.toBeInTheDocument();
    expect(information).toHaveAttribute("aria-expanded", "false");
    await user.click(information);
    expect(screen.getByRole("textbox", { name: "Tên hiển thị" })).toHaveValue("Salon chưa lưu");
    await user.click(information);
    expect(information).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "Tên hiển thị" })).not.toBeInTheDocument();
    await user.click(operationsGroup);
    expect(screen.queryByRole("textbox", { name: "Tên hiển thị" })).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: /Điểm cộng mỗi lượt cắt/ })).toBeVisible();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    const operations = screen.getByRole("navigation", { name: "Lối tắt quản lý" });
    expect(within(operations).getByRole("button", { name: /Chi nhánh và QR/ })).toBeVisible();
    expect(within(operations).getByRole("button", { name: /Nhân viên và quyền/ })).toBeVisible();
    await user.click(within(operations).getByRole("button", { name: /Vòng quay/ }));
    expect(screen.getByRole("heading", { name: "Cấu hình vòng quay" })).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Lối tắt quản lý" })).not.toBeInTheDocument();
  });

  it("explains a blocked save and returns focus to the missing salon name", async () => {
    await openPage();
    await openTab("Cài đặt");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Thông tin salon" }));
    await user.clear(screen.getByRole("textbox", { name: "Tên hiển thị" }));
    await user.click(screen.getByRole("button", { name: "Vận hành" }));
    await user.click(screen.getByRole("switch", { name: "Nhận yêu cầu tích điểm mới" }));
    expect(screen.getByRole("button", { name: "Lưu thông tin salon" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Tên hiển thị đang để trống");
    await user.click(screen.getByRole("button", { name: "Sửa tên hiển thị" }));
    const name = screen.getByRole("textbox", { name: "Tên hiển thị" });
    expect(name).toHaveFocus();
    await user.type(name, "Salon đã sửa");
    await user.click(screen.getByRole("button", { name: "Vận hành" }));
    expect(screen.getByRole("switch", { name: "Nhận yêu cầu tích điểm mới" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Lưu thông tin salon" })).toBeEnabled();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("saves salon display name, public hotline and opening hours from Settings", async () => {
    await openPage();
    await openTab("Cài đặt");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Thông tin salon" }));
    const name = screen.getByRole("textbox", { name: "Tên hiển thị" });
    const hotline = screen.getByRole("textbox", { name: /Hotline hiển thị cho khách/i });
    const hours = screen.getByRole("textbox", { name: /Giờ mở cửa/i });
    expect(hotline).toHaveValue("");
    await user.clear(name);
    await user.type(name, "Salon mới");
    await user.type(hotline, "028 0000 0000");
    await user.type(hours, "Thứ 2–CN, 09:00–20:00");
    mocks.updateProfile.mockResolvedValue({
      ...(await mocks.profile()),
      name: "Salon mới",
      hotline: "028 0000 0000",
      openingHours: "Thứ 2–CN, 09:00–20:00",
    });
    await user.click(screen.getByRole("button", { name: "Lưu thông tin salon" }));
    expect(mocks.updateProfile).toHaveBeenCalledWith({
      salonId: "salon-fixture",
      name: "Salon mới",
      address: "",
      phone: "",
      pointPerVisit: 2,
      hotline: "028 0000 0000",
      openingHours: "Thứ 2–CN, 09:00–20:00",
    });
    expect(await screen.findByText("Đã cập nhật thông tin salon.")).toBeVisible();
  });

  it("keeps trimmed salon/branch scope and disposes subscriptions on filter change and unmount", async () => {
    const view = await openPage();
    expect(mocks.subscribe).toHaveBeenLastCalledWith(
      "salon-fixture",
      null,
      expect.any(Function),
      expect.any(Function),
    );
    await openTab("Duyệt điểm");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Báo cáo salon" }));
    await user.selectOptions(screen.getByLabelText("Chi nhánh đang xem"), "two");
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
    expect(mocks.subscribe).toHaveBeenLastCalledWith(
      "salon-fixture",
      "two",
      expect.any(Function),
      expect.any(Function),
    );
    expect(mocks.overview).toHaveBeenLastCalledWith("salon-fixture", "two");
    view.unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(2);
  });

  it("preserves custom navigation prefixes, unknown-route behavior and listener cleanup", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const view = await openPage();
    const menu = within(screen.getByRole("navigation"));
    const routes = [
      ["/approvals/pending", "Duyệt điểm"],
      ["/branches", "Chi nhánh"],
      ["/staff", "Nhân viên"],
      ["/customers", "Khách hàng"],
      ["/wheel", "Vòng quay"],
      ["/rewards", "Đổi quà"],
      ["/settings", "Cài đặt"],
      ["/delete-account", "Cài đặt"],
      ["/overview", "Tổng quan"],
      ["/queue", "Tổng quan"],
      ["/not-an-owner-route", "Tổng quan"],
    ];
    for (const [route, label] of routes) {
      await act(async () =>
        window.dispatchEvent(new CustomEvent("haircut:navigate", { detail: route })),
      );
      expect(menu.getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");
    }
    const handler = add.mock.calls.find(([event]) => event === "haircut:navigate")?.[1];
    expect(handler).toBeDefined();
    view.unmount();
    expect(remove).toHaveBeenCalledWith("haircut:navigate", handler);
  });

  it("keeps unsaved approval notes across tabs and never approves if saving fails", async () => {
    await openPage();
    await openTab("Duyệt điểm");
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText("Ghi chú kiểu tóc (không bắt buộc)"));
    await user.type(screen.getByLabelText("Ghi chú kiểu tóc (không bắt buộc)"), "Form mới");
    await openTab("Tổng quan");
    await openTab("Duyệt điểm");
    expect(screen.getByLabelText("Ghi chú kiểu tóc (không bắt buộc)")).toHaveValue("Form mới");
    mocks.saveNote.mockRejectedValue(new Error("Không lưu được ghi chú mẫu"));
    await user.click(screen.getByRole("button", { name: "Duyệt" }));
    expect(await screen.findByText("Không lưu được ghi chú mẫu")).toBeVisible();
    expect(mocks.saveNote).toHaveBeenCalledWith({
      salonId: "salon-fixture",
      requestId: request.id,
      note: "Form mới",
    });
    expect(mocks.approve).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("saves a changed note before confirmation and sends the same request only after explicit approval", async () => {
    await openPage();
    await openTab("Duyệt điểm");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Ghi chú kiểu tóc (không bắt buộc)"), " mới");
    await user.click(screen.getByRole("button", { name: "Duyệt" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Cộng 2 điểm cho Khách mẫu");
    expect(mocks.saveNote).toHaveBeenCalledOnce();
    expect(mocks.approve).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Duyệt điểm" }));
    await screen.findByText("Đã duyệt cộng điểm và lưu lịch sử cắt tóc.");
    // Characterizes the existing captured request, not a new payload contract.
    expect(mocks.approve).toHaveBeenCalledWith(request);
  });

  it("keeps rejection cancellation write-free and displays server errors on explicit rejection", async () => {
    await openPage();
    await openTab("Duyệt điểm");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Từ chối" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Hủy" }));
    expect(mocks.reject).not.toHaveBeenCalled();
    mocks.reject.mockRejectedValue(new Error("Quyền bị từ chối mẫu"));
    await user.click(screen.getByRole("button", { name: "Từ chối" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Từ chối" }));
    expect(await screen.findByText("Quyền bị từ chối mẫu")).toBeVisible();
    expect(mocks.reject).toHaveBeenCalledWith(request);
  });

  it("keeps consent, photo-read warning and failed upload drafts without approving points", async () => {
    mocks.subscribe.mockImplementation((_salon, _branch, next) => {
      next([{ ...request, photoReadError: true }]);
      return mocks.unsubscribe;
    });
    mocks.upload.mockRejectedValue(new Error("Ảnh lỗi mẫu"));
    await openPage();
    await openTab("Duyệt điểm");
    expect(screen.getByRole("status")).toHaveTextContent("Các ảnh đã lưu vẫn được giữ");
    const user = userEvent.setup();
    await user.upload(
      screen.getByLabelText("Chọn ảnh kiểu tóc cho Khách mẫu"),
      new File(["fixture"], "fixture.jpg", { type: "image/jpeg" }),
    );
    await user.click(screen.getByRole("button", { name: "Tải 1 ảnh" }));
    expect(await screen.findByText("Ảnh lỗi mẫu")).toBeVisible();
    expect(screen.getByRole("button", { name: "Tải 1 ảnh" })).toBeEnabled();
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        salonId: "salon-fixture",
        branchId: "one",
        customerId: request.customerId,
        sessionId: request.sessionId,
      }),
    );
    expect(mocks.savePhotos).not.toHaveBeenCalled();
    expect(mocks.approve).not.toHaveBeenCalled();
  });

  it("does not enable photo capture without explicit customer consent", async () => {
    mocks.subscribe.mockImplementation((_salon, _branch, next) => {
      next([{ ...request, customer: { ...request.customer, allowPhoto: false } }]);
      return mocks.unsubscribe;
    });
    await openPage();
    await openTab("Duyệt điểm");
    expect(screen.getByLabelText("Chụp ảnh kiểu tóc cho Khách mẫu")).toBeDisabled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("retains wheel edits across tabs, keeps numeric bounds and saves the unchanged contract/version", async () => {
    await openPage();
    await openTab("Vòng quay");
    const user = userEvent.setup();
    const points = screen.getByLabelText("Số điểm cần để quay");
    await user.clear(points);
    await user.type(points, "10001");
    expect(points).toHaveValue(10000);
    await user.clear(screen.getByLabelText("Tên ô 1"));
    await user.type(screen.getByLabelText("Tên ô 1"), "Quà mẫu");
    await openTab("Tổng quan");
    const preview = screen.getByRole("region", { name: "Vòng quay tự do" });
    expect(within(preview).getByText(defaultLuckyWheelConfig.slots[0].label)).toBeVisible();
    expect(within(preview).queryByText("Quà mẫu")).toBeNull();
    await openTab("Vòng quay");
    expect(screen.getByLabelText("Tên ô 1")).toHaveValue("Quà mẫu");
    await user.click(screen.getByRole("button", { name: "Lưu vòng quay" }));
    await screen.findByText("Đã lưu cấu hình vòng quay.");
    const expected = structuredClone(defaultLuckyWheelConfig);
    expected.requiredPoints = 10000;
    expected.slots[0].label = "Quà mẫu";
    expect(mocks.saveWheel).toHaveBeenLastCalledWith("salon-fixture", expected);
    await user.click(screen.getByRole("button", { name: "Lưu vòng quay" }));
    await waitFor(() => expect(mocks.saveWheel).toHaveBeenCalledTimes(2));
    expect(mocks.saveWheel).toHaveBeenLastCalledWith("salon-fixture", {
      ...expected,
      configVersion: 9,
    });
    await openTab("Tổng quan");
    expect(
      within(screen.getByRole("region", { name: "Vòng quay tự do" })).getByText("Quà mẫu"),
    ).toBeVisible();
  });

  it("spins only enabled salon gifts after confirming the cost and customer", async () => {
    const config = structuredClone(defaultLuckyWheelConfig);
    config.slots.forEach((slot, index) => {
      slot.active = index === 1;
    });
    mocks.wheel.mockResolvedValue(config);
    mocks.searchCustomers.mockResolvedValue({
      customers: [{ id: "customer", name: "Lan", phoneLast3: "007", points: 5 }],
      nextCursor: null,
    });
    const checked = {
      points: 5,
      requiredPoints: 5,
      configVersion: 1,
      slots: [config.slots[1]],
      selectedSlotId: null,
    };
    mocks.previewSpin.mockResolvedValueOnce(checked);
    mocks.counterSpin.mockResolvedValueOnce({
      rewardId: "fixture",
      rewardName: config.slots[1].label,
      isWinning: true,
      pointsAfter: 0,
      configVersion: 1,
      selectedSlotId: config.slots[1].slotId,
    });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await openPage();
    const wheel = screen.getByRole("region", { name: "Vòng quay tự do" });
    expect(within(wheel).queryByText(config.slots[0].label)).toBeNull();
    expect(within(wheel).getByText(config.slots[1].label)).toBeVisible();
    const user = userEvent.setup();
    await user.type(within(wheel).getByRole("textbox"), "0900000007{Enter}");
    await user.click(await within(wheel).findByRole("button", { name: /Lan/ }));
    await user.click(within(wheel).getByRole("button", { name: "Quay ngay" }));
    expect(mocks.counterSpin).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Quay và trừ 5 điểm" }));
    await within(wheel).findByText(/Đã lưu quà/);
    expect(within(wheel).getByRole("status")).toHaveTextContent(config.slots[1].label);
    expect(mocks.saveWheel).not.toHaveBeenCalled();
    expect(mocks.approve).not.toHaveBeenCalled();
    expect(mocks.overview).not.toHaveBeenCalled();
  });

  it("keeps wheel drafts and existing error text when saving fails", async () => {
    mocks.saveWheel.mockRejectedValue(new Error("Phiên bản cấu hình đã thay đổi mẫu"));
    await openPage();
    await openTab("Vòng quay");
    await userEvent.setup().click(screen.getByRole("button", { name: "Lưu vòng quay" }));
    expect(await screen.findByText("Phiên bản cấu hình đã thay đổi mẫu")).toBeVisible();
    expect(screen.getByRole("button", { name: "Lưu vòng quay" })).toBeEnabled();
  });
});
