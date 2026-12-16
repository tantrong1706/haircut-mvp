import { RotateCw, Scissors, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LuckyWheelConfig } from "../../services/types";
import { activeWheelSlots } from "../../services/wheel";
import {
  previewSalonWheel,
  searchSalonCustomers,
  type CustomerLookupResult,
  type SalonWheelCheck,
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
  preview?: LuckyWheelConfig | null;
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

export function SalonFreeWheel({ salonId, branchId, preview, canLookup = true }: Props) {
  const standalone = preview !== undefined;
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<CustomerLookupResult[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<CustomerLookupResult | null>(null);
  const [check, setCheck] = useState<SalonWheelCheck | null>(null);
  const [phase, setPhase] = useState<"idle" | "search" | "check" | "spin">("idle");
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState("");
  const timer = useRef<number>();
  const revision = useRef(0);
  const locked = useRef(false);
  const slots = check?.slots ?? (preview ? activeWheelSlots(preview) : []);
  const labels = slots.length
    ? slots.map((slot) => slot.label)
    : standalone
      ? []
      : ["1", "2", "3", "4", "5", "6"];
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
    setMatches(null);
    setCursor(null);
    setSelected(null);
    setCheck(null);
    setPhase("idle");
    setError("");
    setResult("");
  }

  async function search(next?: string) {
    if (!canLookup || !validQuery(query) || busy || selected) return;
    const token = ++revision.current;
    setPhase("search");
    setError("");
    try {
      const page = await searchSalonCustomers({
        salonId,
        branchId,
        term: query.trim(),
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
    if (!ready || busy || locked.current || !check || !selected) return;
    const token = ++revision.current;
    locked.current = true;
    setPhase("check");
    setError("");
    setResult("");
    try {
      const fresh = await previewSalonWheel({
        salonId,
        branchId,
        customerId: selected.id,
        spin: true,
        configVersion: check.configVersion,
      });
      if (token !== revision.current) return;
      setCheck(fresh);
      if (fresh.points < fresh.requiredPoints) return;
      if (fresh.configVersion !== check.configVersion) {
        setRotation(0);
        setError("Quà hoặc mức điểm vừa thay đổi. Vui lòng kiểm tra rồi quay lại.");
        return;
      }
      const index = fresh.slots.findIndex((slot) => slot.slotId === fresh.selectedSlotId);
      if (index < 0 || !Number.isSafeInteger(fresh.points) || !(fresh.requiredPoints > 0)) {
        setError("Chưa xác nhận được kết quả. Vui lòng thử lại.");
        return;
      }
      const target = (360 - (index * 360) / fresh.slots.length) % 360;
      setRotation((current) => current + 1440 + ((target - (current % 360) + 360) % 360));
      const finish = () => {
        timer.current = undefined;
        locked.current = false;
        setResult(fresh.slots[index].label);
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
      setError(err instanceof Error ? err.message : "Chưa kiểm tra được điểm.");
      setSelected(null);
      setCheck(null);
    } finally {
      if (token === revision.current && timer.current === undefined) {
        locked.current = false;
        setPhase("idle");
      }
    }
  }

  return (
    <section
      className={
        standalone ? "salon-free-wheel owner-wheel-preview" : "salon-free-wheel staff-wheel-preview"
      }
      aria-label="Vòng quay tự do"
    >
      <img
        className="salon-dial-studio"
        src="/assets/salon-hero.webp"
        alt=""
        width="1600"
        height="764"
      />
      <div className="salon-free-wheel-copy">
        <h2>Vòng quay tự do</h2>
        <p className="wheel-terms">
          {threshold ? `Cần ${threshold} điểm. ` : ""}Quay thử, không trừ điểm hay phát quà.
        </p>
        {!canLookup ? (
          <p>Chọn chi nhánh và dùng tài khoản có quyền tra cứu khách.</p>
        ) : selected && check ? (
          <div className="wheel-selection">
            <div>
              <strong>{salonCustomerName(selected)}</strong>{" "}
              <small>{salonPhoneLabel(selected)}</small>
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
                placeholder="Tên, SĐT hoặc 3 số cuối…"
                value={query}
                onChange={(event) => reset(event.target.value)}
              />
              <button
                type="submit"
                aria-label="Tìm khách quay"
                disabled={busy || !validQuery(query)}
              >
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
                      {salonCustomerName(customer)} <small>{salonPhoneLabel(customer)}</small>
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
            <>
              Quay thử: <strong>{result}</strong>
            </>
          ) : check && check.points < check.requiredPoints ? (
            `Còn thiếu ${check.requiredPoints - check.points} điểm.`
          ) : matches?.length === 0 ? (
            "Không tìm thấy khách."
          ) : ready ? (
            "Đủ điểm để quay."
          ) : (
            ""
          )}
        </div>
        {error ? <p role="alert">{error}</p> : null}
        {!standalone && (
          <button
            className="salon-spin-action"
            type="button"
            onClick={() => void spin()}
            disabled={busy || !ready}
          >
            <RotateCw aria-hidden="true" />
            {phase === "spin" ? "Đang quay…" : "Quay ngay"}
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
            style={{ transform: `rotate(${rotation}deg)`, background: previewFace(labels.length) }}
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
                  {standalone ? outcome : index + 1}
                </span>
              );
            })}
          </div>

          {!standalone && (
            <span className="salon-free-wheel-hub">
              <Scissors />
            </span>
          )}
        </div>
        {standalone && (
          <button
            type="button"
            className="owner-spin-hub"
            aria-label={phase === "spin" ? "Đang quay…" : "Quay ngay"}
            aria-description={labels.join(", ")}
            disabled={busy || !ready}
            onClick={() => void spin()}
          >
            {phase === "spin" ? "…" : "Quay"}
          </button>
        )}
      </div>
    </section>
  );
}
