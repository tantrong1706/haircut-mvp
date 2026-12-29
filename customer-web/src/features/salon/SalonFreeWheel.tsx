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

import { PrizeDial, PrizeHeading } from "../../components/PrizeDial";
import { usePrizeDial } from "../../components/usePrizeDial";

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
  const { dial, play } = usePrizeDial(JSON.stringify([salonId, branchId, selected?.id]));
  const [result, setResult] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pendingKey, setPendingKey] = useState("");
  const revision = useRef(0);
  const locked = useRef(false);
  const slots = check?.slots ?? preview?.slots ?? [];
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
      setPhase("spin");
      if (!(await play(index, check.slots.length)) || token !== revision.current) return;
      setCheck({ ...check, points: fresh.pointsAfter });
      setResult(
        fresh.isWinning ? `Đã lưu quà vào hồ sơ: ${fresh.rewardName}` : "Chưa trúng quà lần này.",
      );
    } catch (err) {
      if (token !== revision.current) return;
      setError(err instanceof Error ? err.message : "Chưa xác nhận được lượt quay.");
    } finally {
      if (token === revision.current) {
        locked.current = false;
        setPhase("idle");
      }
    }
  }

  return (
    <>
      <section className="salon-free-wheel prize-salon" aria-label="Vòng quay tự do">
        <div className="salon-free-wheel-copy">
          <PrizeHeading as="h2" />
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
        <div className="prize-stage">
          <PrizeDial
            {...dial}
            slots={slots}
            spinning={phase === "spin"}
            buttonLabel={phase === "spin" ? "Đang quay..." : "Quay ngay"}
            enabled={!busy && ready && !pendingKey}
            onSpin={() => setConfirming(true)}
          />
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
