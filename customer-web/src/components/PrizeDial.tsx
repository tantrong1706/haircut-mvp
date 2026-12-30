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

export function PrizeHeading({ as: Heading }: { as: "h1" | "h2" }) {
  return (
    <>
      <span className="tet-wish">Chúc mừng năm mới</span>
      <Heading>Vòng quay may mắn</Heading>
    </>
  );
}

const colors = ["#71132d", "#fff0d6", "#b32b43", "#71132d", "#fff0d6", "#b32b43"];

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
  if (!count) return "#481522";
  const step = 360 / count;
  return `conic-gradient(${Array.from({ length: count }, (_, index) => {
    // Keep the last and first sectors distinct, including four-prize wheels.
    const color = count === 4 && index === 3 ? colors[1] : colors[index];
    return `${color} ${step * index}deg ${step * (index + 1)}deg`;
  }).join(",")})`;
}

function DialBezel() {
  return (
    <svg className="prize-frame" viewBox="0 0 400 400" aria-hidden="true">
      <circle cx="200" cy="200" r="195" fill="none" stroke="#ffedce" strokeWidth="2" />
      <circle cx="200" cy="200" r="185" fill="none" stroke="#431421" strokeWidth="16" />
      <circle
        cx="200"
        cy="200"
        r="185"
        fill="none"
        stroke="#ddb081"
        strokeWidth="6"
        strokeDasharray="1 8.69"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${i * 30} 200 200)`}
          d="M200 7 204 15 200 23 196 15Z"
          fill="#fff1c8"
        />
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
      <DialBezel />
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
        <path d="M27 63 4 19 14 3h26l10 16Z" fill="#ffdb9d" stroke="#50172a" strokeWidth="2" />
        <path d="M27 54 9 19l8-12h20l8 12Z" fill="#a30c32" />
        <path
          d="M27 11c1 9 3 11 11 12-8 1-10 3-11 13-1-10-3-12-11-13 8-1 10-3 11-12Z"
          fill="#fff3da"
        />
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
