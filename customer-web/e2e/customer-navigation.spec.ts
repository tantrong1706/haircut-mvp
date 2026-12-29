import { expect, test } from "@playwright/test";

const qr = {
  qrType: "branch",
  salonId: "salon-e2e",
  branchId: "branch-e2e",
  qrToken: "signed-e2e",
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((sessionQr) => {
    (window as typeof window & { __haircutWebAuthTestMode?: boolean }).__haircutWebAuthTestMode =
      true;
    localStorage.setItem("haircut_test_web_auth_uid", "web-test-uid");
    localStorage.setItem(
      `haircut_test_web_session:${sessionQr.salonId}`,
      JSON.stringify({
        identityProvider: "firebase",
        firebaseUid: "web-test-uid",
        salonName: "Salon mẫu",
        salonHotline: "028 0000 0000",
        salonOpeningHours: "Thứ 2–CN, 09:00–20:00",
        branchAddress: "123 Nguyễn Huệ",
        branchDirectionsEnabled: true,
        sessionId: "session-e2e",
        zaloUserId: "",
        sessionStatus: "completed",
        customer: {
          customerId: "web-test-salon-e2e",
          name: "Khách Web",
          phoneLast4: "4567",
          points: 7,
          allowPhoto: true,
        },
        qr: {
          qrType: sessionQr.qrType,
          salonId: sessionQr.salonId,
          branchId: sessionQr.branchId,
          mirrorId: "",
        },
      }),
    );
    localStorage.setItem(`haircut_test_web_points:${sessionQr.salonId}`, "7");
    localStorage.setItem(
      `haircut_test_web_history:${sessionQr.salonId}`,
      JSON.stringify([
        {
          id: "record-e2e",
          createdAt: "20/06/2026",
          staffName: "Nam",
          note: "Fade thấp",
          photoUrls: [],
          hasCustomerPhotos: true,
          pointsAdded: 1,
        },
      ]),
    );
    localStorage.setItem(
      `haircut_test_web_spin:${sessionQr.salonId}`,
      JSON.stringify({
        rewardId: "reward-e2e",
        rewardName: "Gội đầu miễn phí",
        rewardCode: "TEST-ONLY",
        pointsAfter: 2,
        isWinning: true,
        selectedIndex: 1,
        selectedSlotId: "slot-2",
        configVersion: 1,
      }),
    );
  }, qr);
});

test("khách chuyển qua điểm, lịch sử, vòng quay và quà", async ({ page }) => {
  await page.goto(`/?${new URLSearchParams(qr)}`);

  await expect(page.getByRole("heading", { name: "Khách Web" })).toBeVisible();
  await expect(page.getByRole("link", { name: "028 0000 0000" })).toHaveAttribute("href", "tel:02800000000");
  await expect(page.getByText("Thứ 2–CN, 09:00–20:00")).toBeVisible();
  await expect(page.getByText("123 Nguyễn Huệ")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Chỉ đường" })).toHaveCount(0);
  await page.getByRole("button", { name: "Lịch sử" }).last().click();
  await expect(page.getByRole("heading", { name: "Lịch sử cắt tóc" })).toBeVisible();
  await expect(page.getByText("20/06/2026")).toBeVisible();
  await expect(page.getByLabel("Đã cộng 1 điểm")).toBeVisible();
  await expect(page.getByText("Fade thấp")).toHaveCount(0);
  await expect(page.locator(".history-page img")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Điểm" }).click();
  await page.getByRole("button", { name: /Quay ngay|Xem vòng quay/ }).click();
  await expect(page.getByRole("heading", { name: "Vòng quay may mắn" })).toBeVisible();

  await page.getByRole("button", { name: "Mã quà" }).click();
  await expect(page.getByRole("heading", { name: "Quà của tôi" })).toBeVisible();
});

test("khách mở và đóng ảnh của lượt cắt trong Lịch sử", async ({ page }) => {
  const photoUrl = "https://storage.googleapis.com/demo-haircut/photo.jpg?X-Goog-Signature=fixture";
  await page.addInitScript(({ salonId, url }) => {
    localStorage.setItem(`haircut_test_web_visit_photos:${salonId}`, JSON.stringify({ "record-e2e": [url] }));
  }, { salonId: qr.salonId, url: photoUrl });
  await page.route(photoUrl, (route) => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPioAAAAASUVORK5CYII=", "base64"),
  }));
  await page.goto(`/?${new URLSearchParams(qr)}`);
  await page.getByRole("button", { name: "Lịch sử" }).last().click();
  await expect(page.getByRole("img", { name: "Ảnh kiểu tóc 1" })).toHaveCount(0);
  await page.getByRole("button", { name: "Xem ảnh ngày 20/06/2026" }).click();
  const photo = page.getByRole("img", { name: "Ảnh kiểu tóc 1" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(page.getByText("Fade thấp")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Ẩn ảnh ngày 20/06/2026" }).click();
  await expect(photo).toHaveCount(0);
});

test("khách cập nhật mã quà vừa được xác nhận ở thiết bị khác", async ({ page }) => {
  await page.goto(`/?${new URLSearchParams(qr)}`);
  await expect(page.getByRole("heading", { name: "Khách Web" })).toBeVisible();
  const key = `haircut_test_web_rewards:${qr.salonId}`;
  const reward = {
    id: "reward-sync", rewardName: "Quà kiểm thử", rewardCode: "HC-SYNC",
    status: "unused", redemptionScope: "salon", allowedBranchIds: [],
  };
  await page.evaluate(({ key, reward }) => localStorage.setItem(key, JSON.stringify([reward])), { key, reward });
  await page.getByRole("button", { name: "Quà và quay", exact: true }).click();
  await expect(page.getByRole("img", { name: "QR quà Quà kiểm thử" })).toBeVisible();
  await page.evaluate(({ key, reward }) => localStorage.setItem(key, JSON.stringify([{ ...reward, status: "used" }])), { key, reward });
  await page.getByRole("button", { name: "Cập nhật mã quà" }).click();
  await expect(page.getByRole("region", { name: "Lịch sử quà" }).getByText("Đã dùng", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR quà Quà kiểm thử" })).toHaveCount(0);
});

test("chữ thẻ thành viên và điều hướng khách dễ đọc cả trên màn hình hẹp",async ({page})=>{
  await page.setViewportSize({width:360,height:760});
  await page.goto(`/?${new URLSearchParams(qr)}`);
  const card=page.getByRole("region",{name:"Thẻ thành viên"});
  await expect(card).toBeVisible();
  await expect(page.getByText("Tóc mới đón Tết, cả năm như ý!")).toBeVisible();
  const size=await card.getByText("Điểm hiện có").evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  expect(size).toBeGreaterThanOrEqual(14);
  const nav=page.getByRole("navigation",{name:"Điều hướng"});
  const navSize=await nav.getByRole("button",{name:"Điểm"}).evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  expect(navSize).toBeGreaterThanOrEqual(12);
  await expect(card.getByRole("button",{name:"Quay ngay"})).toBeInViewport({ratio:1});
  await page.setViewportSize({width:320,height:640});
  await page.evaluate(()=>document.fonts.ready);
  const action=(await card.getByRole("button",{name:"Quay ngay"}).boundingBox())!;
  expect(action.y + action.height).toBeLessThan((await nav.boundingBox())!.y);
  for(const label of await nav.locator("button span").all()){
    const lines=await label.evaluate(e=>e.getBoundingClientRect().height/parseFloat(getComputedStyle(e).lineHeight));
    expect(lines).toBeLessThan(1.25);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test("giao diện mobile không tràn ngang", async ({ page }) => {
  await page.goto(`/?${new URLSearchParams(qr)}`);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("vòng quay khách giữ nút ở tâm, không bị thanh điều hướng che ở màn hình nhỏ", async ({ page }) => {
  await page.setViewportSize({width:320,height:640});
  await page.goto(`/?${new URLSearchParams(qr)}`);
  await page.getByRole("button", { name: "Quay ngay" }).click();
  const wheel = page.getByTestId("lucky-wheel");
  await expect(wheel).toBeVisible();
  await expect(wheel).toHaveCSS("background-image", /rgb\(113, 19, 45\)/);
  await expect(page.getByText("Chúc mừng năm mới", { exact: true })).toBeVisible();
  const spin = page.getByRole("button", { name: "Quay ngay" });
  await expect(spin).toBeEnabled();
  const disk = (await wheel.boundingBox())!;
  const btn = (await spin.boundingBox())!;
  const nav = (await page.getByRole("navigation", {name:"Điều hướng"}).boundingBox())!;
  expect(btn.y + btn.height).toBeLessThan(nav.y);
  expect(Math.abs(btn.x + btn.width / 2 - disk.x - disk.width / 2)).toBeLessThan(1);
  expect(Math.abs(btn.y + btn.height / 2 - disk.y - disk.height / 2)).toBeLessThan(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("vòng quay chạy đủ timeline và dừng giữa ô backend chọn", async ({ page }) => {
  await page.goto(`/?${new URLSearchParams(qr)}`);
  await page.getByRole("button", { name: /Quay ngay|Xem vòng quay/ }).click();
  await page.getByRole("button", { name: "Quay ngay" }).click();

  const wheel = page.getByTestId("lucky-wheel");
  await expect(wheel).toHaveClass(/animating/);
  await expect(page.getByRole("button", { name: "Đang quay..." })).toBeDisabled();
  expect(await wheel.evaluate((element) => getComputedStyle(element).animationDuration)).toBe(
    "6.5s",
  );

  await expect(page.locator(".reward-result")).toBeVisible({ timeout: 10_000 });
  const finalRotation = Number(await wheel.getAttribute("data-rotation"));
  const normalizedCenter = (((90 + finalRotation) % 360) + 360) % 360;
  expect(normalizedCenter).toBeCloseTo(0, 8);
  const winner = wheel.getByText("Gội đầu miễn phí", { exact: true });
  const landed = await winner.evaluate((label) => {
    const dial = label.closest(".wheel")!;
    const sector = label.parentElement!;
    const matrix = new DOMMatrix(getComputedStyle(dial).transform).multiply(
      new DOMMatrix(getComputedStyle(sector).transform),
    );
    const face = dial.getBoundingClientRect();
    const text = sector.getBoundingClientRect();
    return {
      tilt: Math.atan2(matrix.b, matrix.a),
      offset: text.left + text.width / 2 - (face.left + face.width / 2),
      aboveCenter: text.top < face.top + face.height / 2,
    };
  });
  expect(landed.tilt).toBeCloseTo(0, 3);
  expect(Math.abs(landed.offset)).toBeLessThan(2);
  expect(landed.aboveCenter).toBe(true);
});

test("trang quyền riêng tư mở độc lập", async ({ page }) => {
  await page.goto("/privacy");
  await expect(
    page.getByRole("heading", { level: 1, name: "Chính sách quyền riêng tư", exact: true }),
  ).toBeVisible();
});
