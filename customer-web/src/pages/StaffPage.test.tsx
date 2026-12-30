import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffSession } from "../services/operations";
import { StaffPage } from "./StaffPage";

const mocks = vi.hoisted(() => ({
  claimServiceSession: vi.fn(),
  confirmCustomerPointRequest: vi.fn(),
  rejectCustomerPointRequest: vi.fn(),
  cancelServiceSession: vi.fn(),
  deleteHaircutPhoto: vi.fn(),
  uploadHaircutPhoto: vi.fn(),
  recoverHaircutPhotoUploads: vi.fn(),
  submitPointRequest: vi.fn(),
  listenActiveSessions: vi.fn(),
  getBranchQrSettings: vi.fn(),
  getSalonProfile: vi.fn(),
  createManualCustomer: vi.fn(),
  getSalonWheelDisplay: vi.fn(),
  previewSalonWheel: vi.fn(),
  searchSalonCustomers: vi.fn(),
  spinSalonWheel: vi.fn(),
}));
vi.mock("../services/manualCustomer", () => ({createManualCustomer: mocks.createManualCustomer}));

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => "blob:staff-photo-preview"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

vi.mock("../services/operations", () => ({
  claimServiceSession: mocks.claimServiceSession,
  confirmCustomerPointRequest: mocks.confirmCustomerPointRequest,
  rejectCustomerPointRequest: mocks.rejectCustomerPointRequest,
  cancelServiceSession: mocks.cancelServiceSession,
  submitPointRequest: mocks.submitPointRequest,
  listenActiveSessions: mocks.listenActiveSessions,
  getBranchQrSettings: mocks.getBranchQrSettings,
  getSalonProfile: mocks.getSalonProfile,
  getSalonWheelDisplay: mocks.getSalonWheelDisplay,
  previewSalonWheel: mocks.previewSalonWheel,
  searchSalonCustomers: mocks.searchSalonCustomers,
  spinSalonWheel: mocks.spinSalonWheel,
  formatDateTime: () => "09:00 12/07/2026",
}));

vi.mock("../services/customerPhotos", () => ({
  MAX_HAIRCUT_PHOTOS: 3,
  deleteHaircutPhoto: mocks.deleteHaircutPhoto,
  uploadHaircutPhoto: mocks.uploadHaircutPhoto,
  recoverHaircutPhotoUploads: mocks.recoverHaircutPhotoUploads,
}));

vi.mock("../services/monitoring", () => ({
  trackEvent: vi.fn(),
  withMonitoringTrace: (_name: string, action: () => Promise<unknown>) => action(),
}));

const waitingSession: StaffSession = {
  id: "session-a",
  salonId: "salon-a",
  branchId: "branch-a",
  branchName: "Chi nhánh Quận 1",
  branchAddress: "1 Nguyễn Huệ",
  mirrorId: "mirror-1",
  mirrorName: "Gương 1",
  customerId: "customer-a",
  status: "waiting",
  assignedStaffId: "",
  assignedStaffName: "",
  claimedAtMs: null,
  createdAtMs: Date.now(),
  expiresAtMs: Date.now() + 60_000,
  cancellationReason: "",
  customer: {
    id: "customer-a",
    name: "Anh Tân",
    phoneLast4: "6789",
    points: 4,
    allowPhoto: false,
  },
};

let sessionsForTest: StaffSession[] = [waitingSession];

describe("StaffPage", () => {
  it("lets staff jump to the live queue without selecting or writing a visit", async () => {
    const user = userEvent.setup();
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Nam",avatarUrl:"",
      role:"staff",isActive:true,branchId:"branch-a",branchIds:["branch-a"]}} />);
    const link=await screen.findByRole("link",{name:/Danh sách chờ/});
    const queue=screen.getByRole("region",{name:"Danh sách chờ"});
    expect(link).toHaveAttribute("href","#"+queue.id);
    await user.click(link);
    expect(queue).toHaveFocus();
    expect(mocks.claimServiceSession).not.toHaveBeenCalled();
    expect(mocks.submitPointRequest).not.toHaveBeenCalled();
  });
  it("opens the assigned salon's wheel with real gift labels, then checks the selected customer", async () => {
    const user = userEvent.setup();
    const display = { configVersion: 7, requiredPoints: 6, slots: [{slotId:"a", label:"Gội thư giãn"}] };
    mocks.getSalonWheelDisplay.mockResolvedValueOnce(display);
    mocks.searchSalonCustomers.mockResolvedValueOnce({customers:[{id:"c1",name:"Kiên",phoneLast3:"789",points:6}],nextCursor:null});
    mocks.previewSalonWheel.mockResolvedValueOnce({...display, points:6});
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Nam",avatarUrl:"",
      role:"staff",isActive:true,branchId:"branch-a",branchIds:["branch-a"],canRedeemRewards:true}} />);
    const wheel = within(await screen.findByRole("region",{name:"Vòng quay tự do"}));
    expect(await wheel.findByText("Gội thư giãn")).toBeVisible();
    expect(mocks.getSalonWheelDisplay).toHaveBeenCalledWith({salonId:"salon-a",branchId:"branch-a"});
    const spin = wheel.getByRole("button",{name:"Quay ngay"});
    expect(spin).toHaveTextContent(/^Quay$/);
    expect(spin).toBeDisabled();
    expect(mocks.previewSalonWheel).not.toHaveBeenCalled();
    await user.type(wheel.getByRole("textbox"), "0900000789{Enter}");
    expect(mocks.searchSalonCustomers).toHaveBeenCalledWith(expect.objectContaining({term:"789"}));
    await user.click(await wheel.findByRole("button",{name:/Kiên/}));
    await waitFor(() => expect(spin).toBeEnabled());
    expect(mocks.previewSalonWheel).toHaveBeenCalledWith({salonId:"salon-a",branchId:"branch-a",customerId:"c1"});
    await user.click(spin);
    expect(screen.getByRole("dialog")).toHaveTextContent(/Kiên.*trừ 6 điểm/);
    await user.click(screen.getByRole("button",{name:"Hủy"}));
    expect(mocks.spinSalonWheel).not.toHaveBeenCalled();
    expect(mocks.listenActiveSessions).toHaveBeenCalledWith("salon-a",["branch-a"],expect.any(Function),expect.any(Function),true);
  });

  it("shows the wheel without enabling it for staff without reward permission", async () => {
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Nam",avatarUrl:"",
      role:"staff",isActive:true,branchId:"branch-a",branchIds:["branch-a"]}} />);
    expect(await screen.findByRole("button", {name:"Thêm khách trực tiếp"})).toBeVisible();
    expect(screen.getByRole("region", {name:"Vòng quay tự do"})).toBeVisible();
    expect(screen.getByRole("button", {name:"Quay ngay"})).toBeDisabled();
    expect(mocks.getSalonWheelDisplay).not.toHaveBeenCalled();
    expect(screen.getByText("••• 789")).toBeVisible();
    expect(screen.queryByText(/6789/)).not.toBeInTheDocument();
    expect(mocks.createManualCustomer).not.toHaveBeenCalled();
  });

  it("keeps a response-first manual visit selected while its listener is delayed", async () => {
    const actor = userEvent.setup();
    mocks.createManualCustomer.mockResolvedValue({ customerId: "manual-customer", sessionId: "manual-delayed" });
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Nam",avatarUrl:"",
      role:"staff",isActive:true,branchId:"branch-a",branchIds:["branch-a"]}} />);
    await actor.click(await screen.findByRole("button", {name: "Thêm khách trực tiếp"}));
    await actor.type(screen.getByLabelText("Tên khách", {exact:true}), "Khách mới chờ mạng");
    await actor.click(screen.getByRole("button", {name:"Tạo lượt chờ"}));
    await screen.findByText("Đã tạo lượt chờ xác nhận. Chưa cộng điểm.");
    expect(screen.queryByRole("heading", {name:"Anh Tân"})).not.toBeInTheDocument();
    const session: StaffSession = {
      ...waitingSession, id: "manual-delayed", status: "pending_approval", approvalMode: "staff_confirmation",
      customer: {...waitingSession.customer!, name:"Khách mới chờ mạng", points:0},
    };
    await act(async () => {
      const listeners = mocks.listenActiveSessions.mock.calls;
      listeners[listeners.length - 1][2]([waitingSession, session]);
    });
    expect(await screen.findByRole("heading", {name:"Khách mới chờ mạng"})).toBeVisible();
    expect(screen.queryByText(/hiệu lực 30 phút/)).not.toBeInTheDocument();
    expect(mocks.confirmCustomerPointRequest).not.toHaveBeenCalled();
  });
  it("creates a manual pending visit in the staff queue without confirming or awarding it", async () => {
    const actor = userEvent.setup();
    mocks.createManualCustomer.mockImplementation(async () => {
      const session = {
        ...waitingSession, id: "manual-session", status: "pending_approval" as const,
        approvalMode: "staff_confirmation", pointsRequested: 2, photoConsentGranted: false,
        customer: {...waitingSession.customer!, name: "Khách tại tiệm", points: 0},
      };
      sessionsForTest = [session];
      const listeners = mocks.listenActiveSessions.mock.calls;
      listeners[listeners.length - 1][2]([session]);
      return { customerId: session.customerId, sessionId: session.id };
    });
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Nam",avatarUrl:"",
      role:"staff",isActive:true,branchId:"branch-a",branchIds:["branch-a"]}} />);
    await actor.click(await screen.findByRole("button", {name: "Thêm khách trực tiếp"}));
    await actor.type(screen.getByLabelText("Tên khách", {exact:true}), "Khách tại tiệm");
    await actor.click(screen.getByRole("button", {name:"Tạo lượt chờ"}));
    expect(await screen.findByRole("heading", {name:"Khách tại tiệm"})).toBeVisible();
    expect(screen.getByRole("button", {name:"Xác nhận cộng 2 điểm"})).toBeEnabled();
    expect(mocks.createManualCustomer).toHaveBeenCalledWith(expect.objectContaining({
      salonId:"salon-a",branchId:"branch-a",startVisit:true,allowPhoto:false,
    }));
    expect(mocks.confirmCustomerPointRequest).not.toHaveBeenCalled();
    expect(mocks.submitPointRequest).not.toHaveBeenCalled();
  });
  it.each(["staff", "owner"] as const)("never offers salon deletion inside the staff workspace (%s)", async role => {
    render(<StaffPage currentUser={{uid:"staff-a",salonId:"salon-a",name:"Fixture",avatarUrl:"",role,isActive:true,branchId:"branch-a",branchIds:["branch-a"]}}/>);
    await screen.findByRole("heading",{name:"Xác nhận tích điểm"});
    expect(screen.queryByRole("button",{name:"Yêu cầu xóa salon"})).not.toBeInTheDocument();
    expect(screen.queryByRole("heading",{name:"Xóa salon và tài khoản"})).not.toBeInTheDocument();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    sessionsForTest = [waitingSession];
    mocks.getSalonProfile.mockResolvedValue({
      id: "salon-a",
      name: "HAIRCUT Studio",
      address: "",
      phone: "",
      pointPerVisit: 2,
      freeCustomerLimit: 50,
    });
    mocks.getBranchQrSettings.mockResolvedValue({
      salonQrUrl: "",
      branches: [
        {
          id: "branch-a",
          salonId: "salon-a",
          name: "Chi nhánh Quận 1",
          address: "1 Nguyễn Huệ",
          phone: "",
          qrUrl: "",
          isActive: true,
        },
      ],
    });
    mocks.listenActiveSessions.mockImplementation(
      (
        _salonId: string,
        _branchIds: string[] | null,
        onChange: (sessions: StaffSession[]) => void,
      ) => {
        onChange(sessionsForTest);
        return vi.fn();
      },
    );
    mocks.claimServiceSession.mockResolvedValue({
      status: "serving",
      assignedStaffId: "staff-a",
      assignedStaffName: "Nam",
    });
    mocks.cancelServiceSession.mockResolvedValue({ ok: true, status: "cancelled" });
    mocks.confirmCustomerPointRequest.mockResolvedValue({
      ok: true,
      alreadyProcessed: false,
      pointsAdded: 2,
      pointsAfter: 6,
    });
    mocks.rejectCustomerPointRequest.mockResolvedValue({ ok: true, alreadyProcessed: false });
    mocks.uploadHaircutPhoto.mockResolvedValue({
      id: "photo-a",
      path: "salons/salon-a/customers/customer-a/sessions/session-a/" + `op-${"a".repeat(40)}.jpg`,
      url: "https://firebasestorage.googleapis.com/photo-a.jpg",
    });
    mocks.recoverHaircutPhotoUploads.mockResolvedValue([]);
    mocks.deleteHaircutPhoto.mockResolvedValue(undefined);
    mocks.submitPointRequest.mockResolvedValue({
      requestId: "session-a",
      status: "pending_approval",
      pointsAdded: 2,
    });
  });

  it("bắt buộc nhận khách trước khi ghi chú và gửi điểm", async () => {
    const user = userEvent.setup();
    render(
      <StaffPage
        currentUser={{
          uid: "staff-a",
          salonId: "salon-a",
          name: "Nam",
          avatarUrl: "",
          role: "staff",
          isActive: true,
          canRedeemRewards: false,
          canAwardPointsDirectly: false,
          branchId: "branch-a",
          branchIds: ["branch-a"],
        }}
      />,
    );

    const note = await screen.findByPlaceholderText(/Fade thấp/i);
    expect(note).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Nhận khách/i }));
    await waitFor(() => expect(mocks.claimServiceSession).toHaveBeenCalledOnce());
    expect(note).toBeEnabled();

    await user.type(note, "Giữ form cũ");
    await user.click(screen.getByRole("button", { name: /Hoàn tất và gửi duyệt 2 điểm/i }));

    await waitFor(() => expect(mocks.submitPointRequest).toHaveBeenCalledOnce());
    expect(screen.getByText("Đang chờ chủ duyệt")).toBeInTheDocument();
  });

  it("chụp ảnh cho khách đã đồng ý và gửi ảnh cùng yêu cầu duyệt", async () => {
    sessionsForTest = [
      {
        ...waitingSession,
        status: "serving",
        assignedStaffId: "staff-a",
        assignedStaffName: "Nam",
        customer: {
          ...waitingSession.customer!,
          allowPhoto: true,
        },
      },
    ];
    const user = userEvent.setup();
    render(
      <StaffPage
        currentUser={{
          uid: "staff-a",
          salonId: "salon-a",
          name: "Nam",
          avatarUrl: "",
          role: "staff",
          isActive: true,
          canRedeemRewards: false,
          canAwardPointsDirectly: false,
          branchId: "branch-a",
          branchIds: ["branch-a"],
        }}
      />,
    );

    const photo = new File([new Uint8Array([1, 2, 3])], "toc-moi.jpg", {
      type: "image/jpeg",
    });
    await user.upload(await screen.findByLabelText("Chụp ảnh kiểu tóc"), photo);
    await user.click(screen.getByRole("button", { name: "Tải 1 ảnh" }));

    await waitFor(() => expect(mocks.uploadHaircutPhoto).toHaveBeenCalledOnce());
    expect(await screen.findByAltText("Ảnh kiểu tóc 1")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Fade thấp/i), "Fade thấp, giữ mái");
    await user.click(screen.getByRole("button", { name: /Hoàn tất và gửi duyệt 2 điểm/i }));

    await waitFor(() =>
      expect(mocks.submitPointRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          photoUrls: [],
          photoPaths: [
            "salons/salon-a/customers/customer-a/sessions/session-a/" + `op-${"a".repeat(40)}.jpg`,
          ],
        }),
      ),
    );
  });

  it("nhân viên tin cậy hoàn tất và cộng điểm ngay không cần ghi chú", async () => {
    sessionsForTest = [
      {
        ...waitingSession,
        status: "serving",
        assignedStaffId: "staff-a",
        assignedStaffName: "Nam",
      },
    ];
    mocks.submitPointRequest.mockResolvedValue({
      requestId: "session-a",
      status: "approved",
      pointsAdded: 2,
      pointsAfter: 6,
    });
    const user = userEvent.setup();
    render(
      <StaffPage
        currentUser={{
          uid: "staff-a",
          salonId: "salon-a",
          name: "Nam",
          avatarUrl: "",
          role: "staff",
          isActive: true,
          canRedeemRewards: false,
          canAwardPointsDirectly: true,
          branchId: "branch-a",
          branchIds: ["branch-a"],
        }}
      />,
    );

    await user.click(await screen.findByRole("button", { name: /Hoàn tất và cộng ngay 2 điểm/i }));

    await waitFor(() => expect(mocks.submitPointRequest).toHaveBeenCalledOnce());
    expect(screen.getByText("Đã hoàn tất và cộng 2 điểm cho khách.")).toBeInTheDocument();
    expect(screen.getByText("Chưa có khách")).toBeInTheDocument();
  });

  it("yêu cầu QR mới cho nhân viên chụp ảnh và xác nhận điểm mà không nhận khách", async () => {
    sessionsForTest = [
      {
        ...waitingSession,
        status: "pending_approval",
        approvalMode: "staff_confirmation",
        photoConsentGranted: true,
        customer: { ...waitingSession.customer!, allowPhoto: true },
      },
    ];
    const user = userEvent.setup();
    render(
      <StaffPage
        currentUser={{
          uid: "staff-a",
          salonId: "salon-a",
          name: "Nam",
          avatarUrl: "",
          role: "staff",
          isActive: true,
          canRedeemRewards: false,
          canAwardPointsDirectly: false,
          branchId: "branch-a",
          branchIds: ["branch-a"],
        }}
      />,
    );

    expect(await screen.findByPlaceholderText(/Fade thấp/i)).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Nhận khách/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chụp ảnh kiểu tóc")).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Xác nhận cộng 2 điểm" }));

    await waitFor(() => expect(mocks.confirmCustomerPointRequest).toHaveBeenCalledOnce());
    expect(mocks.confirmCustomerPointRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        salonId: "salon-a",
        session: expect.objectContaining({ id: "session-a", branchId: "branch-a" }),
        // An untouched note is omitted so a saved draft is not erased.
        note: undefined,
        photoPaths: [],
      }),
    );
    expect(screen.getByText("Đã xác nhận và cộng 2 điểm cho khách.")).toBeInTheDocument();
  });

  it("nhân viên có thể từ chối yêu cầu QR tại đúng chi nhánh", async () => {
    sessionsForTest = [
      {
        ...waitingSession,
        status: "pending_approval",
        approvalMode: "staff_confirmation",
        photoConsentGranted: true,
      },
    ];
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(
      <StaffPage
        currentUser={{
          uid: "staff-a",
          salonId: "salon-a",
          name: "Nam",
          avatarUrl: "",
          role: "staff",
          isActive: true,
          canRedeemRewards: false,
          canAwardPointsDirectly: false,
          branchId: "branch-a",
          branchIds: ["branch-a"],
        }}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Từ chối yêu cầu" }));

    await waitFor(() => expect(mocks.rejectCustomerPointRequest).toHaveBeenCalledOnce());
  });
});
