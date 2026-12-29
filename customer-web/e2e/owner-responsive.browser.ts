import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.hostname === "127.0.0.1" ? route.continue() : route.abort();
  });
  await page.goto("/e2e/fixtures/owner-responsive.html", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "CH Hair Studio" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quay ngay", exact: true })).toBeDisabled();
});

test("staff opens the same full-size gift wheel with a centered spin control", async ({ page }) => {
  const ownerDial = page.locator(".prize-dial");
  await expect(page.getByText("Chúc mừng năm mới", { exact: true })).toBeVisible();
  const face = page.getByTestId("lucky-wheel");
  await expect(face).toHaveCSS("background-image", /rgb\(113, 19, 45\)/);
  const surface = await face.evaluate((element) => getComputedStyle(element).backgroundImage);
  const size = await ownerDial.evaluate((element) => element.getBoundingClientRect().width);
  await page.goto("/e2e/fixtures/owner-responsive.html?staff");
  await expect(page.getByRole("heading", { name: "Xác nhận tích điểm" })).toBeVisible();
  const wheel = page.getByRole("region", { name: "Vòng quay tự do" });
  const dial = wheel.locator(".prize-dial");
  await expect(wheel.getByText("Chúc mừng năm mới", { exact: true })).toBeVisible();
  await expect(wheel.getByTestId("lucky-wheel")).toHaveCSS("background-image", surface);
  const spin = wheel.getByRole("button", { name: "Quay ngay" });
  await expect(spin).toBeInViewport({ ratio: 1 });
  await expect(spin).toBeDisabled();
  const box = await dial.boundingBox();
  const hub = await spin.boundingBox();
  expect(box!.width).toBeCloseTo(size, 0);
  expect(hub!.x + hub!.width / 2).toBeCloseTo(box!.x + box!.width / 2, 0);
  expect(hub!.y + hub!.height / 2).toBeCloseTo(box!.y + box!.height / 2, 0);
  await expect(dial.getByText("Gội đầu miễn phí")).toBeVisible();
  await wheel.getByRole("textbox").fill("678");
  await wheel.getByRole("button", { name: "Tìm khách quay" }).click();
  await wheel.getByRole("button", { name: /Khách mẫu trong danh bạ/ }).click();
  await expect(wheel).toContainText("••• 678");
  await expect(wheel).not.toContainText("0900005678");
  await spin.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Quay và trừ/ })
    .click();
  await verifyCounterSpin(page);
  await expect(spin).toBeDisabled();
  await expect(page.getByRole("button", { name: "Thêm khách trực tiếp" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("owner confirms the cost, receives a gift and finds an existing customer with three digits", async ({
  page,
}) => {
  const wheel = page.getByRole("region", { name: "Vòng quay tự do" });
  await expect(wheel).toBeInViewport();
  await expect(wheel).toHaveCount(1);
  await expect(wheel.getByRole("button", { name: "Quay ngay" })).toHaveCount(1);
  await expect(page.locator(".owner-branch-filter, .manual-customer, .overview-panel")).toHaveCount(
    0,
  );
  const spin = wheel.getByRole("button", { name: "Quay ngay" });
  await expect(spin).toBeInViewport({ ratio: 1 });
  await wheel.getByLabel("Số điện thoại hoặc tên khách").fill("678");
  await wheel.getByRole("button", { name: "Tìm khách quay" }).click();
  await expect(spin).toBeDisabled();
  await wheel.getByRole("button", { name: /Khách mẫu trong danh bạ/ }).click();
  await expect(wheel).toContainText("0900005678");
  await expect(spin).toBeEnabled();
  await wheel.getByRole("button", { name: "Quay ngay" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("Khách mẫu trong danh bạ");
  await expect(confirm).toContainText("0900005678");
  await confirm.getByRole("button", { name: /Quay và trừ \d+ điểm/ }).click();
  await verifyCounterSpin(page);
  await expect(spin).toBeDisabled();
  await page.getByRole("button", { name: "Khách hàng", exact: true }).click();
  const term = page.getByLabel("Tìm khách theo tên hoặc 3 số cuối");
  await term.fill("5678");
  await expect(page.getByRole("button", { name: "Tìm", exact: true })).toBeDisabled();
  await term.fill("678");
  await term.press("Enter");
  await expect(page.getByText("SĐT: 0900005678")).toBeVisible();
});

async function verifyCounterSpin(page: import("@playwright/test").Page) {
  const face = page.getByTestId("lucky-wheel");
  await expect(face).toHaveClass(/animating/);
  await expect(face).toHaveCSS("animation-duration", "6.5s");
  await expect(page.getByText(/Đã lưu quà/)).toBeVisible({ timeout: 10000 });
  expect(Number(await face.getAttribute("data-rotation")) % 360).toBe(270);
  await expect(face.locator(".landed")).toHaveText("Gội đầu miễn phí");
}

test("owner can add a customer with only a name", async ({ page }) => {
  await page.getByRole("button", { name: "Khách hàng", exact: true }).click();
  await page.getByRole("button", { name: "Thêm khách", exact: true }).click();
  const phone = page.getByRole("textbox", { name: "Số điện thoại (không bắt buộc)" });
  await expect(phone).toBeVisible();
  await expect(phone).not.toHaveAttribute("required");
  await page.getByLabel("Tên khách", { exact: true }).fill("Khách không dùng điện thoại");
  await page.getByRole("button", { name: "Lưu khách" }).click();
  await expect(page.getByText("Đã thêm khách vào danh bạ.")).toBeVisible();
  await expect(page.getByText("Khách không dùng điện thoại", { exact: true })).toBeVisible();
});

test("owner creates a manual visit from approvals without awarding points", async ({
  page,
}, info) => {
  await page.getByRole("button", { name: "Duyệt điểm", exact: true }).click();
  await page.getByRole("button", { name: "Thêm khách trực tiếp", exact: true }).click();
  const form = page.getByRole("form", { name: "Tạo lượt khách trực tiếp" });
  await expect(form.getByRole("heading", { name: "Tạo lượt khách trực tiếp" })).toBeVisible();
  await expect(form.getByLabel("Tên khách", { exact: true })).toHaveValue("");
  const phone = form.getByLabel("Số điện thoại (không bắt buộc)");
  await expect(phone).toHaveValue("");
  await form.getByLabel("Tên khách", { exact: true }).fill("Khách trực tiếp mẫu");
  const submit = form.getByRole("button", { name: "Tạo lượt chờ" });
  await phone.fill("090123");
  await submit.click();
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription(/số di động Việt Nam/);
  await expect(form.getByRole("alert")).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include(".manual-customer-form").analyze()).violations,
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await form.screenshot({
    path: info.outputPath("manual-customer-field-error.png"),
    scale: "css",
    style: ".owner-tabs { position: static !important; }",
  });
  await phone.fill("0900004321");
  await expect(form.getByRole("alert")).toHaveCount(0);
  await expect(submit).toBeEnabled();
  expect((await submit.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await form.screenshot({
    path: info.outputPath("manual-customer-card.png"),
    scale: "css",
    style: ".owner-tabs { position: static !important; }",
  });
  await submit.click();
  await expect(
    page.getByText("Đã tạo lượt chờ xác nhận. Chưa cộng điểm.", { exact: true }),
  ).toBeVisible();
  const card = page.locator(".approval-card").filter({ hasText: "Khách trực tiếp mẫu" });
  await expect(card.getByRole("button", { name: "Duyệt", exact: true })).toBeEnabled();
  await expect(card.getByLabel("Ghi chú kiểu tóc (không bắt buộc)")).toBeVisible();
  await card.screenshot({
    path: info.outputPath("manual-visit-pending.png"),
    scale: "css",
    style: ".owner-tabs { position: static !important; }",
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("owner verifies a manual point correction and sees the updated balance", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  await page.getByRole("button", { name: "Điều chỉnh điểm" }).click();
  await page.getByLabel("Thao tác điểm").selectOption("subtract");
  await page.getByLabel("Số điểm điều chỉnh").fill("2");
  await page.getByLabel("Lý do điều chỉnh").fill("Sửa điểm cộng trùng");
  await page.getByRole("button", { name: "Kiểm tra điều chỉnh" }).click();
  await expect(page.getByText(/7 → 5 điểm/)).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận điều chỉnh" }).click();
  await expect(page.getByText("5 điểm", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("owner can save a directory name without changing points or overflowing", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  const card = page.locator(".customer-result-card").first();
  await card.getByRole("button", { name: /Sửa tên khách/ }).click();
  await card.getByRole("textbox", { name: "Tên khách" }).fill("Tên khách đã cập nhật");
  await card.getByRole("button", { name: "Lưu tên" }).click();
  await expect(card.getByText("Tên khách đã cập nhật", { exact: true })).toBeVisible();
  await expect(card.locator(".pill").first()).toHaveText("7 điểm");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("directory puts search and actions within reach at narrow and wide sizes", async ({
  page,
}) => {
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  const input = page.getByLabel("Tìm khách theo tên hoặc 3 số cuối");
  const search = page.getByRole("button", { name: "Tìm", exact: true });
  await expect(input).toBeVisible();
  await expect(page.getByText("SĐT: 0900005678")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const field = (await input.boundingBox())!;
  const button = (await search.boundingBox())!;
  expect(Math.abs(field.y - button.y)).toBeLessThan(4);
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  const card = page.locator(".customer-result-card").first();
  await expect(card.getByRole("button", { name: "Xóa dữ liệu khách" })).toHaveCSS(
    "color",
    "rgb(157, 24, 48)",
  );
  expect(
    await card.getByText("7 điểm").evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
  ).toBeGreaterThanOrEqual(12);
});

test("all owner menu items fit without horizontal scrolling", async ({ page }, info) => {
  await expect(page.locator(".owner-topbar .owner-avatar").getByText("CS")).toBeVisible();
  await page.screenshot({ path: info.outputPath("owner-home.png"), fullPage: true });
  const menu = page.locator(".owner-tabs");
  if (page.viewportSize()!.width >= 1280) {
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x + bounds.width).toBeLessThan(
      (await page.locator(".prize-salon").boundingBox())!.x,
    );
  }
  await expect(menu.getByRole("button")).toHaveCount(8);
  expect(await menu.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  for (const button of await menu.getByRole("button").all()) {
    const box = await button.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
});

test("settings shows three choices and opens only the requested controls", async ({
  page,
}, info) => {
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Cài đặt", exact: true })
    .click();
  const settings = page.getByRole("region", { name: "Cài đặt salon", exact: true });
  const groups = settings.getByRole("navigation", { name: "Nhóm cài đặt" });
  await expect(groups.getByRole("button")).toHaveCount(3);
  await expect(settings.getByRole("textbox", { name: "Tên hiển thị" })).not.toBeVisible();
  await expect(settings.getByRole("button", { name: "Lưu thông tin salon" })).not.toBeVisible();
  expect((await new AxeBuilder({ page }).include(".owner-settings").analyze()).violations).toEqual(
    [],
  );
  await settings.screenshot({
    path: info.outputPath("cai-dat-3-nhom.png"),
    scale: "css",
    style: ".owner-tabs { position: static !important; }",
  });
  const information = groups.getByRole("button", { name: "Thông tin salon" });
  const operations = groups.getByRole("button", { name: "Vận hành" });
  const account = groups.getByRole("button", { name: "Tài khoản & dữ liệu" });
  await information.focus();
  await page.keyboard.press("Enter");
  await expect(information).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "Hồ sơ salon" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Tên hiển thị" })).toHaveValue("CH Hair Studio");
  await expect(page.getByRole("textbox", { name: /Hotline hiển thị cho khách/ })).toHaveValue("");
  await expect(page.getByRole("textbox", { name: /Giờ mở cửa/ })).toHaveValue("");
  const logoHeading = page.getByRole("heading", { name: "Ảnh đại diện salon" });
  await expect(logoHeading).not.toBeVisible();
  await page.getByText("Ảnh và logo salon", { exact: true }).click();
  await expect(logoHeading).toBeVisible();
  await page.getByText("Ảnh và logo salon", { exact: true }).click();
  await page.getByText("Hiển thị với khách", { selector: "summary", exact: true }).click();
  const logoSwitch = page.getByRole("switch", { name: "Hiện logo" });
  await expect(logoSwitch).toBeChecked();
  await logoSwitch.focus();
  await page.keyboard.press("Space");
  await expect(logoSwitch).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Lưu thông tin salon" })).toBeEnabled();
  await logoSwitch.click();
  await expect(page.getByRole("button", { name: "Lưu thông tin salon" })).toBeDisabled();
  await expect(page.getByRole("switch", { name: "Hiện địa chỉ chi nhánh" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Hiện nút Chỉ đường" })).toHaveCount(0);
  const previewButton = page.getByRole("button", { name: "Xem trước thông tin khách" });
  await previewButton.click();
  const preview = page.getByRole("region", { name: "Xem trước thông tin khách" });
  await expect(preview.getByText("Chi nhánh Nguyễn Văn Linh")).toBeVisible();
  await expect(preview.getByRole("link")).toHaveCount(0);
  await expect(previewButton).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await previewButton.click();
  await expect(preview).not.toBeVisible();
  await account.click();
  await expect(page.getByRole("region", { name: "Tài khoản chủ salon" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Quản lý yêu cầu xóa salon" })).toHaveAttribute(
    "href",
    "/delete-account/manage",
  );
  await expect(page.getByLabel("Mật khẩu hiện tại")).not.toBeVisible();
  await operations.click();
  await expect(information).toHaveAttribute("aria-expanded", "false");
  await expect(account).toHaveAttribute("aria-expanded", "false");
  const requestSwitch = page.getByRole("switch", { name: "Nhận yêu cầu tích điểm mới" });
  await expect(requestSwitch).toBeChecked();
  await requestSwitch.click();
  await expect(requestSwitch).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Cho phép quay thưởng" })).toBeChecked();
  const setup = page.getByRole("navigation", { name: "Lối tắt quản lý" });
  expect(await setup.getByRole("button").count()).toBe(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await setup.getByRole("button", { name: /Vòng quay/ }).click();
  await expect(page.getByRole("heading", { name: "Cấu hình vòng quay" })).toBeVisible();
});

test("daily numbers have readable labels and quick actions precede retention", async ({ page }) => {
  await page.getByRole("button", { name: "Duyệt điểm", exact: true }).click();
  await page.getByRole("button", { name: "Báo cáo salon" }).click();
  await expect(page.getByRole("button", { name: "Làm mới", exact: true })).toBeEnabled();
  const sizes = await page
    .locator(".overview-metric > span")
    .evaluateAll((nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)));
  expect(sizes).toHaveLength(7);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const quick = await page.locator(".owner-next-actions").boundingBox();
  const retention = await page.locator(".retention-panel").boundingBox();
  expect(quick!.y).toBeLessThan(retention!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("all management tabs remain usable without page overflow", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const menu = page.getByRole("navigation", { name: "Chọn mục quản lý" });
  for (const label of [
    "Duyệt điểm",
    "Chi nhánh",
    "Nhân viên",
    "Khách hàng",
    "Vòng quay",
    "Đổi quà",
    "Cài đặt",
    "Tổng quan",
  ]) {
    const button = menu.getByRole("button", { name: label, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    if (label === "Đổi quà") {
      await expect(page.getByText("Chi nhánh đổi quà: Chi nhánh Nguyễn Văn Linh")).toBeVisible();
      await expect(page.getByLabel("Mã quà", { exact: true })).toBeEnabled();
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      label,
    ).toBe(true);
  }
  await menu.getByRole("button", { name: "Vòng quay", exact: true }).click();
  const inputs = page.locator(".wheel-slot-row input:not([type=checkbox]), .wheel-slot-row select");
  for (const input of await inputs.all()) {
    const box = await input.boundingBox();
    expect(box!.width, "Wheel form fields must not collapse").toBeGreaterThanOrEqual(70);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath("owner-wheel.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("owner finds and uses a customer's reward without entering a reward code", async ({
  page,
}) => {
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  await page.getByRole("button", { name: "Xem quà có thể dùng" }).click();
  await page.getByLabel("4 số cuối điện thoại để xem quà").fill("5678");
  await page.getByRole("button", { name: "Tải quà của khách" }).click();
  await page.getByRole("button", { name: "Sử dụng Gội đầu kiểm thử" }).click();
  await page.getByRole("button", { name: "Xác nhận đã trao quà" }).click();
  await expect(page.getByText(/Đã xác nhận sử dụng Gội đầu kiểm thử/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sử dụng Gội đầu kiểm thử" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("overview is accessible and confirmation can be cancelled without writes", async ({
  page,
}) => {
  const audit = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    audit.violations.filter((item) => ["critical", "serious"].includes(item.impact || "")),
  ).toEqual([]);
  await expect(
    page.getByText("fixture-owner-salon-not-an-account-number", { exact: true }),
  ).not.toBeVisible();
  await page
    .getByRole("navigation", { name: "Chọn mục quản lý" })
    .getByRole("button", { name: "Duyệt điểm", exact: true })
    .click();
  await page.getByRole("button", { name: "Duyệt", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".approval-card")).toHaveCount(1);
});

test("customer directory opens without typing a search and shows the salon total", async ({
  page,
}) => {
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  await expect(page.getByText("Khách mẫu trong danh bạ", { exact: true })).toBeVisible();
  await expect(page.getByText("Tổng: 1 khách", { exact: true })).toBeVisible();
  await expect(page.getByText("SĐT: 0900005678")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("directory offers points with an explicit customer and branch confirmation, cancel writes nothing", async ({
  page,
}, info) => {
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Khách hàng", exact: true })
    .click();
  await page.getByRole("button", { name: "Tích điểm cho Khách mẫu trong danh bạ" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("0900005678");
  await expect(dialog).toContainText("Chi nhánh Nguyễn Văn Linh");
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("7 điểm", { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath("owner-customers.png"), fullPage: true });
});

test("owner saves a note before points, keeps it across tabs and blocks approval if saving fails", async ({
  page,
}) => {
  const menu = page.getByRole("navigation");
  await menu.getByRole("button", { name: "Duyệt điểm", exact: true }).click();
  const note = page.getByLabel("Ghi chú kiểu tóc (không bắt buộc)");
  await note.fill("Ghi chú đã lưu từ kiểm thử");
  await page.getByRole("button", { name: "Lưu ghi chú", exact: true }).click();
  await expect(page.getByText("Đã lưu ghi chú.", { exact: true })).toBeVisible();
  await menu.getByRole("button", { name: "Tổng quan", exact: true }).click();
  await menu.getByRole("button", { name: "Duyệt điểm", exact: true }).click();
  await expect(note).toHaveValue("Ghi chú đã lưu từ kiểm thử");
  await note.fill("simulate-failure");
  await page.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(page.getByText("Không lưu được ghi chú mẫu", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(note).toHaveValue("simulate-failure");
});
