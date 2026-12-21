import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Coins, Gift, RefreshCcw, Sparkles, Ticket } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { RewardNavigation } from "../components/RewardNavigation";
import { CustomerPrizeDial } from "../components/CustomerPrizeDial";
import "../styles/customer-prizes.css";
import { getCustomerWheelConfig, spinWheel } from "../services/api";
import { trackEvent, withMonitoringTrace } from "../services/monitoring";
import {
  AppSession,
  LuckyWheelConfig,
  SpinResult,
} from "../services/types";
import {
  WHEEL_ANIMATION_DURATION_MS,
  type WheelAnimationPlan,
  activeWheelSlots,
  createWheelAnimationPlan,
  targetWheelRotation,
} from "../services/wheel";

type Props = {
  session: AppSession;
  onSessionChange: (session: AppSession) => void;
  onOpenRewards?: () => void;
};

export function WheelPage({ session, onSessionChange, onOpenRewards }: Props) {
  const [wheelConfig, setWheelConfig] = useState<LuckyWheelConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [animationPlan, setAnimationPlan] = useState<WheelAnimationPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);
  const spinLockRef = useRef(false);
  const animationResolveRef = useRef<(() => void) | null>(null);
  const animationTimeoutRef = useRef<number | null>(null);
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const sessionKey = `${session.firebaseUid || ""}:${session.qr.salonId}:${session.customer.customerId}:${session.sessionId}`;
  const activeSessionKeyRef = useRef(sessionKey);
  const slots = useMemo(() => wheelConfig ? activeWheelSlots(wheelConfig) : [], [wheelConfig]);
  const missingPoints = Math.max(0, (wheelConfig?.requiredPoints ?? 0) - session.customer.points);
  const wheelUnavailable =
    session.features?.maintenanceMode === true || session.features?.luckyWheelEnabled === false;
  const canSpin =
    !wheelUnavailable && !loadingConfig && !spinning && missingPoints === 0 && slots.length > 0;
  const wheelStyle = useMemo(() => {
    const visualRotation = animationPlan?.to ?? rotationDeg;
    const style: CSSProperties &
      Record<`--wheel-angle-${number}`, string> & { "--wheel-label-counter": string } = {
      transform: `rotate(${rotationDeg}deg)`,
      "--wheel-label-counter": `${-visualRotation}deg`,
    };
    animationPlan?.angles.forEach((angle, index) => {
      style[`--wheel-angle-${index}`] = `${angle}deg`;
    });
    return style;
  }, [animationPlan, rotationDeg]);

  const finishWheelAnimation = useCallback(() => {
    const resolve = animationResolveRef.current;
    if (!resolve) return;
    animationResolveRef.current = null;
    if (animationTimeoutRef.current !== null) {
      window.clearTimeout(animationTimeoutRef.current);
      animationTimeoutRef.current = null;
    }
    resolve();
  }, []);

  useEffect(() => {
    if (!animationPlan || !wheelRef.current) return;
    const wheel = wheelRef.current;
    wheel.addEventListener("animationend", finishWheelAnimation);
    return () => wheel.removeEventListener("animationend", finishWheelAnimation);
  }, [animationPlan, finishWheelAnimation]);

  useEffect(() => {
    activeSessionKeyRef.current = sessionKey;
    finishWheelAnimation();
    spinLockRef.current = false;
    setSpinning(false);
    setResult(null);
    setRotationDeg(0);
    setAnimationPlan(null);
    setError(null);
    setStaleNotice(null);
    return () => {
      // Invalidate the owner before resolving an unfinished animation/request.
      activeSessionKeyRef.current = "";
      finishWheelAnimation();
    };
  }, [finishWheelAnimation, sessionKey]);

  useEffect(() => {
    let cancelled = false;
    setLoadingConfig(true);
    setWheelConfig(null);
    getCustomerWheelConfig(session)
      .then((config) => {
        if (!cancelled) {
          setWheelConfig(config);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được cấu hình vòng quay");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadVersion, sessionKey]);

  async function handleSpin() {
    if (!canSpin || !wheelConfig || spinLockRef.current) return;
    spinLockRef.current = true;
    setSpinning(true);
    setResult(null);
    setError(null);
    setStaleNotice(null);
    const spinSessionKey = sessionKey;
    trackEvent("lucky_wheel_spin_started", {
      salon_id: session.qr.salonId,
      points_before: session.customer.points,
      required_points: wheelConfig.requiredPoints,
    });
    try {
      const spinResult = await withMonitoringTrace(
        "lucky_wheel_spin",
        () => spinWheel(session, wheelConfig.configVersion),
        {
          salon_id: session.qr.salonId,
        },
      );
      if (activeSessionKeyRef.current !== spinSessionKey) return;
      const selectedIndex = selectedIndexFromResult(spinResult, slots, wheelConfig.configVersion);
      const targetRotation = targetWheelRotation(rotationDeg, selectedIndex, slots.length);
      await playWheelAnimation(createWheelAnimationPlan(rotationDeg, targetRotation));
      if (activeSessionKeyRef.current !== spinSessionKey) return;
      setResult({ ...spinResult, selectedIndex });
      onSessionChange({
        ...session,
        customer: {
          ...session.customer,
          points: spinResult.pointsAfter,
        },
      });
      trackEvent("lucky_wheel_spin_completed", {
        salon_id: session.qr.salonId,
        selected_index: selectedIndex,
        is_winning: spinResult.isWinning,
        points_after: spinResult.pointsAfter,
      });
    } catch (err) {
      if (activeSessionKeyRef.current !== spinSessionKey) return;
      const message = err instanceof Error ? err.message : "Bạn chưa đủ điểm để quay";
      if (message.includes("Vòng quay vừa được cập nhật")) {
        setStaleNotice("Vòng quay vừa được cập nhật. Vui lòng quay lại.");
        setLoadVersion((value) => value + 1);
      } else {
        setError(message);
      }
    } finally {
      if (activeSessionKeyRef.current === spinSessionKey) {
        spinLockRef.current = false;
        setSpinning(false);
      }
    }
  }

  function playWheelAnimation(plan: WheelAnimationPlan) {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setRotationDeg(plan.to);
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      animationResolveRef.current = () => {
        setRotationDeg(plan.to);
        setAnimationPlan(null);
        resolve();
      };
      setAnimationPlan(plan);
      animationTimeoutRef.current = window.setTimeout(
        finishWheelAnimation,
        WHEEL_ANIMATION_DURATION_MS + 750,
      );
    });
  }

  const cost = !wheelConfig ? "Chưa tải được vòng quay" : wheelConfig.deductPointsAfterSpin
    ? `Mỗi lượt trừ ${wheelConfig.requiredPoints} điểm.`
    : `Cần ${wheelConfig.requiredPoints} điểm để quay, không trừ điểm.`;
  const action = wheelUnavailable ? "Vòng quay đang tạm ngừng"
    : loadingConfig ? "Đang tải vòng quay..."
    : !wheelConfig ? "Chưa tải được vòng quay"
    : spinning ? "Đang quay..."
    : !slots.length ? "Salon chưa bật phần thưởng"
    : missingPoints ? `Cần thêm ${missingPoints} điểm` : "Quay ngay";
  return (
    <section className="page customer-prizes">
      <RewardNavigation active="wheel" onOpenRewards={onOpenRewards} />
      <div className="prize-salon">
        <div className="prize-mast">
          <BrandLogo />
          <span className="prize-balance"><Coins size={17} aria-hidden="true"/>{session.customer.points} điểm</span>
        </div>
        <header className="prize-intro">
          <h1>Vòng quay may mắn</h1>
          <p id="customer-spin-cost">{loadingConfig ? "Đang tải vòng quay..." : cost}</p>
        </header>
        <div className="prize-stage">
          <CustomerPrizeDial wheelRef={wheelRef} slots={slots} rotation={animationPlan?.to ?? rotationDeg}
            style={wheelStyle} animating={!!animationPlan} spinning={spinning} enabled={canSpin}
            buttonLabel={action} onSpin={handleSpin} selectedIndex={result?.selectedIndex} />
        </div>
        <div className="prize-feedback">
          {result ? (
            <div role="status" aria-live="polite" className={`reward-result prize-receipt${result.isWinning ? "" : " no-prize"}`}>
              {result.isWinning ? <Gift size={26} aria-hidden="true"/> : <Sparkles size={26} aria-hidden="true"/>}
              <div>
                <p>{result.isWinning ? "Bạn đã trúng" : "Kết quả lượt quay"}</p>
                <strong>{result.rewardName}</strong>
                <small>{result.isWinning ? "Mã đã lưu trong Quà của tôi." : "Lượt này không tạo mã quà."}</small>
              </div>
              {result.isWinning && onOpenRewards ? (
                <button type="button" onClick={onOpenRewards}>
                  <Ticket size={18} aria-hidden="true"/> Xem quà của tôi
                </button>
              ) : null}
            </div>
          ) : null}
          {wheelUnavailable ? (
            <p className="alert error" role="status">
              {session.features?.maintenanceMode ? "Hệ thống đang bảo trì. Vui lòng quay lại sau." : "Salon đang tạm ngừng vòng quay."}
            </p>
          ) : null}
          {!loadingConfig && !slots.length && !error ? (
            <div className="empty-state">
              <Gift size={30} aria-hidden="true" />
              <strong>Salon chưa bật phần thưởng</strong>
              <p>Vui lòng quay lại sau.</p>
            </div>
          ) : null}
          {error ? (
            <div className="alert error retry-alert" role="alert">
              <span>{error}</span>
              {!loadingConfig && <button type="button" onClick={() => setLoadVersion((value) => value + 1)}>
                <RefreshCcw size={16} aria-hidden="true" /> Tải lại
              </button>}
            </div>
          ) : null}
          {staleNotice ? <p className="alert warning">{staleNotice}</p> : null}
          {!error && !staleNotice && !wheelUnavailable && !loadingConfig && slots.length > 0 && !result ? (
            <p className="prize-prompt" aria-live="polite">
              {spinning ? "Đang quay…" : missingPoints ? `Cần thêm ${missingPoints} điểm để quay.` : <>Chạm <strong>Quay</strong> để thử vận may.</>}
            </p>
          ) : null}
        </div>
        {slots.length > 0 && !loadingConfig ? (
          <details className="prize-menu">
            <summary><Ticket size={18} aria-hidden="true" />Các ô trên vòng quay<ChevronDown size={18} aria-hidden="true" /></summary>
            <ol aria-label="Các ô phần thưởng">
              {slots.map((slot,index)=><li key={slot.slotId} aria-current={result?.selectedIndex===index ? "true" : undefined}>
                <span>{slot.label}</span>{slot.type === "no_prize" ? <small>Không trúng quà</small> : null}
              </li>)}
            </ol>
          </details>
        ) : null}
      </div>
    </section>
  );
}

function selectedIndexFromResult(
  result: SpinResult,
  slots: Array<{ slotId: string }>,
  configVersion: number,
) {
  if (
    Number.isSafeInteger(result.selectedIndex) &&
    result.selectedIndex >= 0 &&
    result.selectedIndex < slots.length &&
    result.configVersion === configVersion &&
    result.selectedSlotId === slots[result.selectedIndex].slotId
  ) {
    return result.selectedIndex;
  }
  throw new Error("Vòng quay vừa được cập nhật. Vui lòng quay lại.");
}
