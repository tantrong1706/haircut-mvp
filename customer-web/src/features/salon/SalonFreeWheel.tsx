import { RotateCw, Scissors } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const outcomes = ["Tươi mới", "Bứt phá", "Tự tin", "Thư giãn", "Năng lượng", "Phong cách"];
const segmentSize = 360 / outcomes.length;
const spinDuration = 1700;

export function SalonFreeWheel() {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<number | null>(null);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function spin() {
    if (timer.current !== undefined) return;
    const index = Math.floor(Math.random() * outcomes.length);
    const target = (360 - index * segmentSize) % 360;
    const finish = () => {
      timer.current = undefined;
      setResult(index);
      setSpinning(false);
    };

    setRotation((current) => current + 4 * 360 + ((target - (current % 360) + 360) % 360));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }

    setSpinning(true);
    setResult(null);
    timer.current = window.setTimeout(finish, spinDuration);
  }

  return (
    <section className="salon-free-wheel" aria-label="Vòng quay tự do">
      <img
        className="salon-dial-studio"
        src="/assets/salon-hero.webp"
        alt=""
        width="1600"
        height="764"
      />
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
        <div className="salon-free-wheel-disc" style={{ transform: `rotate(${rotation}deg)` }}>
          {outcomes.map((outcome, index) => {
            const angle = (index * Math.PI * 2) / outcomes.length;
            return (
              <span
                key={outcome}
                style={{
                  left: `${50 + 34 * Math.sin(angle)}%`,
                  top: `${50 - 34 * Math.cos(angle)}%`,
                  transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
                }}
              >
                {index + 1}
              </span>
            );
          })}
        </div>
        <span className="salon-free-wheel-hub">
          <Scissors />
        </span>
      </div>
      <div className="salon-free-wheel-copy">
        <h2>Vòng quay tự do</h2>
        <div aria-live="polite" className="salon-free-wheel-result" aria-atomic="true">
          {result !== null ? (
            <>
              <span>Ô {result + 1}</span>
              <span className="salon-spin-prefix">Kết quả: </span>
              {outcomes[result]}
            </>
          ) : (
            "Không trừ điểm hay phát quà."
          )}
        </div>
        <button className="salon-spin-action" type="button" onClick={spin} disabled={spinning}>
          <RotateCw aria-hidden="true" />
          {spinning ? "Đang quay…" : "Quay ngay"}
        </button>
      </div>
    </section>
  );
}
