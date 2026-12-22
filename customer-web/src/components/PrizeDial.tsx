import { type CSSProperties, type Ref } from "react";
import {
  Droplets,
  Gift,
  LockKeyhole,
  Package,
  Percent,
  RotateCw,
  Scissors,
  Sparkles,
  Wind,
} from "lucide-react";
import "../styles/customer-prizes.css";

type DialSlot = { slotId: string; label: string };

const colors = ["#17483f", "#ffebbd", "#923326", "#17483f", "#ffebbd", "#923326"];

function prizeIcon(slot: DialSlot) {
  if (/may mắn|lần sau|không trúng/iu.test(slot.label)) return Sparkles;
  if (slot.label.includes("%") || /giảm/iu.test(slot.label)) return Percent;
  if (/gội/iu.test(slot.label)) return Droplets;
  if (/hấp|sấy/iu.test(slot.label)) return Wind;
  if (/sáp|chai/iu.test(slot.label)) return Package;
  if (/cắt/iu.test(slot.label)) return Scissors;
  return Gift;
}

function dialBackground(count: number) {
  if (!count) return "#223831";
  const step = 360 / count;
  return `conic-gradient(${Array.from({ length: count }, (_, index) => {
    // Keep the last and first sectors distinct, including four-prize wheels.
    const color = count === 4 && index === 3 ? colors[1] : colors[index];
    return `${color} ${step * index}deg ${step * (index + 1)}deg`;
  }).join(",")})`;
}

function BrassFrame() {
  return (
    <svg className="prize-frame" viewBox="0 0 400 400" aria-hidden="true">
      <circle cx="200" cy="200" r="196" fill="none" stroke="#fff0c1" strokeWidth="1.4" />
      <circle cx="200" cy="200" r="185" fill="none" stroke="#533517" strokeWidth="15" />
      <circle
        cx="200"
        cy="200"
        r="185"
        fill="none"
        stroke="#d19850"
        strokeWidth="12"
        strokeDasharray="1.2 3.65"
      />
      <circle cx="200" cy="200" r="192" fill="none" stroke="#ffe3a4" strokeWidth="1.5" />
      <circle cx="200" cy="200" r="175" fill="none" stroke="#5f3c20" strokeWidth="1.5" />
      {Array.from({ length: 24 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 15} 200 200)`}>
          <circle cx="200" cy="15" r="5.7" fill="#452910" />
          <circle cx="200" cy="14.8" r="4.4" fill="#eda853" />
          <circle cx="200" cy="14" r="3.3" fill="#fff4c9" />
        </g>
      ))}
    </svg>
  );
}

type Props = {
  slots: DialSlot[];
  descriptionId?: string;
  rotation: number;
  style: CSSProperties;
  wheelRef: Ref<HTMLDivElement>;
  animating: boolean;
  spinning: boolean;
  enabled: boolean;
  buttonLabel: string;
  onSpin: () => void;
  selectedIndex?: number;
};

export function PrizeDial({
  descriptionId,
  slots,
  rotation,
  style,
  wheelRef,
  animating,
  spinning,
  enabled,
  buttonLabel,
  onSpin,
  selectedIndex,
}: Props) {
  return (
    <div className="prize-dial">
      <BrassFrame />
      <div
        ref={wheelRef}
        className={`wheel${spinning ? " spinning" : ""}${animating ? " animating" : ""}`}
        data-testid="lucky-wheel"
        data-rotation={rotation}
        style={{ ...style, background: dialBackground(slots.length) }}
        aria-hidden="true"
      >
        {slots.map((slot, index) => {
          const degrees = ((index + 0.5) * 360) / slots.length;
          const angle = (degrees * Math.PI) / 180;
          const Icon = prizeIcon(slot);
          const ivory = index % 3 === 1 || (slots.length === 4 && index === 3);
          return (
            <div
              key={slot.slotId}
              className={index === selectedIndex ? "prize-sector landed" : "prize-sector"}
            >
              {slots.length > 1 && (
                <i
                  className="prize-spoke"
                  style={{ transform: `rotate(${degrees - 180 / slots.length}deg)` }}
                />
              )}
              <span
                className={`wheel-label prize-inscription${ivory ? " ivory" : ""}`}
                title={slot.label}
                style={{
                  left: `${50 + 32 * Math.sin(angle)}%`,
                  top: `${50 - 32 * Math.cos(angle)}%`,
                  transform: "translate(-50%, -50%) rotate(var(--wheel-label-counter))",
                }}
              >
                <Icon aria-hidden="true" />
                <span>{slot.label}</span>
              </span>
            </div>
          );
        })}
      </div>
      <svg className="prize-needle" viewBox="0 0 54 66" aria-hidden="true">
        <path
          d="M27 63C24 50 4 33 4 24a23 23 0 1 1 46 0c0 9-20 26-23 39Z"
          fill="#ffd787"
          stroke="#533015"
          strokeWidth="3"
        />
        <path d="M27 56 12 31a17 17 0 1 1 30 0Z" fill="#973426" stroke="#fff0c8" strokeWidth="2" />
        <path d="M27 10 30 20 40 23 30 26 27 36 24 26 14 23 24 20Z" fill="#ffe6a4" />
      </svg>
      <button
        className="prize-hub"
        type="button"
        aria-label={buttonLabel}
        aria-describedby={descriptionId}
        aria-description={descriptionId ? undefined : slots.map((slot) => slot.label).join(", ")}
        disabled={!enabled}
        onClick={onSpin}
      >
        {spinning ? (
          <RotateCw aria-hidden="true" />
        ) : enabled ? (
          <Scissors aria-hidden="true" />
        ) : (
          <LockKeyhole aria-hidden="true" />
        )}
        <span>{spinning ? "Đang quay" : "Quay"}</span>
      </button>
    </div>
  );
}
