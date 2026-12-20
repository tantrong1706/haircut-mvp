import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { OwnerConfirmDialog } from "../../components/OwnerConfirmDialog";
import {
  getSalonWheelDisplay,
  previewSalonWheel,
  spinSalonWheel,
  searchSalonCustomers,
  type CustomerLookupResult,
  type SalonWheelCheck,
  type SalonWheelDisplay,
} from "../../services/operations";
import { salonCustomerName, salonPhoneLabel } from "./customerLabel";

const spinDuration = 1700;
function previewFace(count: number) {
  if (count < 2) return "#fae7bc";
  const angle = 360 / count;
  const slices = Array.from({ length: count }, (_, i) => {
    const color = i % 2 ? "#a63b26" : i === count - 1 ? "#e7bb78" : "#fae7bc";
    return `#d9ab66 ${i * angle}deg ${i * angle + 0.6}deg, ${color} ${i * angle + 0.6}deg ${(i + 1) * angle}deg`;
  });
  return `conic-gradient(from ${-angle / 2}deg, ${slices.join(",")})`;
}

type Props = {
  salonId: string;
  branchId?: string;
  preview?: Pick<SalonWheelDisplay, "slots" | "requiredPoints"> | null;
  previewMessage?: string;
  staffSearch?: boolean;
  phoneLabel?: typeof salonPhoneLabel;
  canLookup?: boolean;
};

function validQuery(term: string) {
  const value = term.trim();
  if (/\p{L}/u.test(value)) return value.length >= 2;
  return (
    /^\d{3}$/.test(value.replace(/\s/g, "")) ||
    /^(?:0|\+?84)[35789]\d{8}$/.test(value.replace(/[\s().-]/g, ""))
  );
}

// Staff cannot read the owner's private wheel document. Request just its visible face.
export function StaffCounterWheel(props: {
  salonId: string;
  branchId: string;
  canLookup: boolean;
}) {
  const { salonId, branchId, canLookup } = props;
  const [display, setDisplay] = useState<SalonWheelDisplay | null>(null);
  const [message, setMessage] = useState("Đang tải quà của salon…");
  useEffect(() => {
    if (!canLookup) return;
    let current = true;
    getSalonWheelDisplay({ salonId, branchId }).then(
      (face) => {
        if (current) setDisplay(face);
      },
      () => {
        if (current) setMessage("Chưa tải được quà. Chọn khách để kiểm tra lại.");
      },
    );
    return () => {
      current = false;
    };
  }, [salonId, branchId, canLookup]);
  return <SalonFreeWheel {...props} staffSearch preview={display} previewMessage={message} />;
}

export function SalonFreeWheel({
  salonId,
  branchId,
  preview,
  previewMessage,
  staffSearch = false,
  phoneLabel = salonPhoneLabel,
  canLookup = true,
}: Props) {
  const [query, setQuery] = useState("");
  const searchTerm =
    staffSearch && !/\p{L}/u.test(query) ? query.replace(/\D/g, "").slice(-3) : query.trim();
  const validSearch =
    validQuery(query) && (!staffSearch || searchTerm.replace(/\D/g, "").length <= 3);
  const [matches, setMatches] = useState<CustomerLookupResult[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<CustomerLookupResult | null>(null);
  const [check, setCheck] = useState<SalonWheelCheck | null>(null);
  const [phase, setPhase] = useState<"idle" | "search" | "check" | "spin">("idle");
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pendingKey, setPendingKey] = useState("");
  const timer = useRef<number>();
  const revision = useRef(0);
  const locked = useRef(false);
  const slots = check?.slots ?? preview?.slots ?? [];
  const labels = slots.map((slot) => slot.label);
  const busy = phase !== "idle";
  const ready =
    canLookup &&
    !!selected &&
    !!check &&
    !!slots.length &&
    Number.isSafeInteger(check.points) &&
    Number.isSafeInteger(check.requiredPoints) &&
    check.requiredPoints > 0 &&
    check.points >= check.requiredPoints;
  const threshold = check?.requiredPoints ?? preview?.requiredPoints;

  useEffect(
    () => () => {
      revision.current++;
      window.clearTimeout(timer.current);
    },
    [],
  );

  function reset(value: string) {
    revision.current++;
    setQuery(value);
    setConfirming(false);
    setPendingKey("");
    setMatches(null);
    setCursor(null);
    setSelected(null);
    setCheck(null);
    setPhase("idle");
    setError("");
    setResult("");
  }

  async function search(next?: string) {
    if (!canLookup || !validSearch || busy || selected) return;
    const token = ++revision.current;
    setPhase("search");
    setError("");
    try {
      const page = await searchSalonCustomers({
        salonId,
        branchId,
        term: searchTerm,
        wheelLookup: true,
        cursor: next,
        pageSize: 5,
      });
      if (token !== revision.current) return;
      setMatches((items) => (next ? [...(items ?? []), ...page.customers] : page.customers));
      setCursor(page.nextCursor);
    } catch (err) {
      if (token === revision.current)
        setError(err instanceof Error ? err.message : "Chưa tìm được khách.");
    } finally {
      if (token === revision.current) setPhase("idle");
    }
  }

  async function choose(customer: CustomerLookupResult) {
    if (!canLookup || busy) return;
    const token = ++revision.current;
    setError("");
    setPhase("check");
    try {
      const data = await previewSalonWheel({ salonId, branchId, customerId: customer.id });
      if (token !== revision.current) return;
      setQuery("");
      setMatches(null);
      setCursor(null);
      setSelected(customer);
      setCheck(data);
      setRotation(0);
    } catch (err) {
      if (token === revision.current)
        setError(err instanceof Error ? err.message : "Chưa kiểm tra được điểm.");
    } finally {
      if (token === revision.current) setPhase("idle");
    }
  }

  async function spin() {
    if (!ready || busy || locked.current || !check || !selected || (!confirming && !pendingKey))
      return;
    const token = ++revision.current;
    locked.current = true;
    setConfirming(false);
    setPhase("check");
    setError("");
    setResult("");
    try {
      const idempotencyKey = pendingKey || crypto.randomUUID();
      setPendingKey(idempotencyKey);
      const fresh = await spinSalonWheel({
        salonId,
        branchId,
        customerId: selected.id,
        expectedPoints: check.points,
        configVersion: check.configVersion,
        idempotencyKey,
      });
      if (token !== revision.current) return;
      const index = check.slots.findIndex((slot) => slot.slotId === fresh.selectedSlotId);
      if (
        index < 0 ||
        !fresh.rewardId ||
        !fresh.rewardName ||
        typeof fresh.isWinning !== "boolean" ||
        fresh.configVersion !== check.configVersion ||
        fresh.pointsAfter !== check.points - check.requiredPoints
      ) {
        setError("Chưa xác nhận được kết quả. Kiểm tra hồ sơ khách trước khi quay lượt mới.");
        return;
      }
      setPendingKey("");
      const target = (360 - (index * 360) / check.slots.length) % 360;
      setRotation((current) => current + 1440 + ((target - (current % 360) + 360) % 360));
      const finish = () => {
        timer.current = undefined;
        locked.current = false;
        setCheck({ ...check, points: fresh.pointsAfter });
        setResult(
          fresh.isWinning ? `Đã lưu quà vào hồ sơ: ${fresh.rewardName}` : "Chưa trúng quà lần này.",
        );
        setPhase("idle");
      };
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        finish();
      } else {
        setPhase("spin");
        timer.current = window.setTimeout(finish, spinDuration);
      }
    } catch (err) {
      if (token !== revision.current) return;
      setError(err instanceof Error ? err.message : "Chưa xác nhận được lượt quay.");
    } finally {
      if (token === revision.current && timer.current === undefined) {
        locked.current = false;
        setPhase("idle");
      }
    }
  }

  return (
    <>
      <section className="salon-free-wheel" aria-label="Vòng quay tự do">
        <img
          className="salon-dial-studio"
          src="/assets/salon-hero.webp"
          alt=""
          width="1600"
          height="764"
        />
        <div className="salon-free-wheel-copy">
          <h2>Vòng quay tự do</h2>
          {canLookup && (
            <p className="wheel-terms">
              {threshold
                ? `${threshold} điểm mỗi lượt. Quà trúng được lưu vào hồ sơ.`
                : (previewMessage ?? "Chọn khách để kiểm tra điểm trước khi quay.")}
            </p>
          )}
          {!canLookup ? (
            <p>Chọn chi nhánh và dùng tài khoản có quyền đổi quà.</p>
          ) : selected && check ? (
            <div className="wheel-selection">
              <div>
                <strong>{salonCustomerName(selected)}</strong> <small>{phoneLabel(selected)}</small>
                <p>
                  {check.points} / {check.requiredPoints} điểm
                </p>
              </div>
              <button
                type="button"
                className="wheel-reset"
                aria-label="Đổi khách"
                disabled={busy}
                onClick={() => reset("")}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <form
                className="wheel-find"
                onSubmit={(event) => {
                  event.preventDefault();
                  void search();
                }}
              >
                <input
                  aria-label="Số điện thoại hoặc tên khách"
                  name="wheelCustomer"
                  inputMode="text"
                  enterKeyHint="search"
                  autoComplete="off"
                  maxLength={80}
                  placeholder={staffSearch ? "Tên hoặc 3 số cuối…" : "Tên, SĐT hoặc 3 số cuối…"}
                  value={query}
                  onChange={(event) => reset(event.target.value)}
                />
                <button type="submit" aria-label="Tìm khách quay" disabled={busy || !validSearch}>
                  <Search size={19} aria-hidden="true" />
                </button>
              </form>
              {matches?.length ? (
                <div className="wheel-matches">
                  {matches.length > 1 || cursor ? (
                    <p>Có nhiều khách trùng. Đối chiếu tên trước khi chọn.</p>
                  ) : null}
                  {matches.map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void choose(customer)}
                    >
                      <span>
                        {salonCustomerName(customer)} <small>{phoneLabel(customer)}</small>
                      </span>
                      <strong>{customer.points} điểm</strong>
                    </button>
                  ))}
                  {cursor ? (
                    <button type="button" disabled={busy} onClick={() => void search(cursor)}>
                      Xem thêm khách
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
          <div role="status" aria-atomic="true" className="salon-free-wheel-result">
            {phase === "search" ? (
              "Đang tìm…"
            ) : phase === "check" ? (
              "Đang kiểm tra điểm…"
            ) : phase === "spin" ? (
              "Đang quay…"
            ) : result ? (
              <strong>{result}</strong>
            ) : check && check.points < check.requiredPoints ? (
              `Còn thiếu ${check.requiredPoints - check.points} điểm.`
            ) : matches?.length === 0 ? (
              "Không tìm thấy khách."
            ) : ready && !pendingKey ? (
              "Đủ điểm để quay."
            ) : (
              ""
            )}
          </div>
          {error ? <p role="alert">{error}</p> : null}
          {pendingKey && !busy && (
            <button type="button" className="secondary-button" onClick={() => void spin()}>
              Thử lại lượt này
            </button>
          )}
        </div>
        <div className="wheel-stage-counter">
          <div className="salon-free-wheel-visual" aria-hidden="true">
            <svg className="salon-dial-rim" viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r="96" stroke="#fff2cb" strokeWidth="1.25" fill="#35231d" />
              <circle cx="100" cy="100" r="88" stroke="#af8c54" strokeWidth="2" fill="#ebc688" />
              {Array.from({ length: 36 }, (_, tick) => (
                <path
                  key={tick}
                  d={tick % 3 ? "M100 7v2" : "M100 6v5"}
                  stroke="#f1d198"
                  strokeWidth={tick % 3 ? 1.35 : 2.5}
                  strokeLinecap="round"
                  transform={`rotate(${tick * 10} 100 100)`}
                />
              ))}
            </svg>
            <svg className="salon-free-wheel-pointer" viewBox="0 0 32 38" aria-hidden="true">
              <path
                d="M3 11Q3 1 16 1T29 11Q29 17 16 36Q3 17 3 11Z"
                fill="#f4cd83"
                stroke="#644c26"
                strokeWidth="1.5"
              />
              <circle cx="16" cy="12" r="5" stroke="#fdf2cd" fill="#32261c" />
            </svg>
            <div
              className="salon-free-wheel-disc"
              style={{
                transform: `rotate(${rotation}deg)`,
                background: previewFace(labels.length || 6),
              }}
            >
              {labels.map((outcome, index) => {
                const angle = (index * Math.PI * 2) / labels.length;
                return (
                  <span
                    key={slots[index]?.slotId ?? index}
                    title={outcome}
                    style={{
                      left: `${50 + 34 * Math.sin(angle)}%`,
                      top: `${50 - 34 * Math.cos(angle)}%`,
                      transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
                    }}
                  >
                    {outcome}
                  </span>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            className="salon-spin-hub"
            aria-label={phase === "spin" ? "Đang quay…" : "Quay ngay"}
            aria-description={labels.join(", ")}
            disabled={busy || !ready || !!pendingKey}
            onClick={() => setConfirming(true)}
          >
            {phase === "spin" ? "…" : "Quay"}
          </button>
        </div>
      </section>
      <OwnerConfirmDialog
        request={
          confirming && ready && selected && check
            ? {
                title: "Xác nhận quay thưởng",
                description: `${salonCustomerName(selected)} · ${phoneLabel(selected)}. Lượt này trừ ${check.requiredPoints} điểm kể cả khi không trúng quà. Còn lại ${check.points - check.requiredPoints} điểm.`,
                confirmLabel: `Quay và trừ ${check.requiredPoints} điểm`,
                onConfirm: spin,
              }
            : null
        }
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void spin()}
      />
    </>
  );
}
