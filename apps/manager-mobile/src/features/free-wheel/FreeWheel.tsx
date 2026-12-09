import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { ArrowLeft, CircleDot, PencilLine } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  FREE_WHEEL_MAX_LABEL_LENGTH,
  FREE_WHEEL_MAX_OPTIONS,
  FREE_WHEEL_SPIN_MS,
  getWheelSpin,
  readWheelOptions,
  saveWheelOptions,
  validateWheelOptions,
  wheelSliceCenter,
} from "./freeWheel";
import "./freeWheel.css";

const colors = ["#0b4e3b", "#236c54", "#1f5272", "#775116", "#6b4275", "#255b62"];

export function FreeWheelShortcut({ storageKey }: { storageKey: string }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState(() => readWheelOptions(storageKey));
  const [storageFailed, setStorageFailed] = useState(false);

  return (
    <>
      <section className="manager-free-wheel-card" aria-label="Vòng quay tự do">
        <span className="manager-free-wheel-card-icon">
          <CircleDot aria-hidden="true" />
        </span>
        <div>
          <h2>Vòng quay tự do</h2>
          <p>Bốc ngẫu nhiên, dùng riêng trên máy này.</p>
        </div>
        <button className="manager-button primary" type="button" onClick={() => setOpen(true)}>
          Quay ngay
        </button>
      </section>
      {open ? (
        <FreeWheelDialog
          options={options}
          storageFailed={storageFailed}
          onSave={(next) => {
            setOptions(next);
            setStorageFailed(!saveWheelOptions(storageKey, next));
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function FreeWheelDialog({
  options,
  storageFailed,
  onSave,
  onDismiss,
}: {
  options: string[];
  storageFailed: boolean;
  onSave: (options: string[]) => void;
  onDismiss: () => void;
}) {
  const [editing, setEditing] = useState(options.length < 2);
  const [draft, setDraft] = useState(options.join("\n"));
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [winner, setWinner] = useState("");
  const [spinning, setSpinning] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const titleId = useId();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    returnRef.current?.focus();
    document.body.style.overflow = "hidden";

    const backListener =
      Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("App")
        ? App.addListener("backButton", () => dialog.close()).catch(() => undefined)
        : undefined;

    return () => {
      void backListener?.then((listener) => listener?.remove()).catch(() => undefined);
      window.clearTimeout(timer.current);
      // Removing the node closes the modal; close synchronously for StrictMode too.
      if (dialog.open) dialog.close();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateWheelOptions(draft);
    if (!parsed.options) {
      setError(parsed.error);
      return;
    }
    onSave(parsed.options);
    setDraft(parsed.options.join("\n"));
    setWinner("");
    setRotation(0);
    setError("");
    setEditing(false);
  }

  function spin() {
    if (timer.current !== undefined || options.length < 2) return;
    const next = getWheelSpin(rotation, options.length);
    setRotation(next.rotation);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      setWinner(options[next.index]);
      return;
    }
    setWinner("");
    setSpinning(true);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setWinner(options[next.index]);
      setSpinning(false);
    }, FREE_WHEEL_SPIN_MS);
  }

  return (
    <dialog
      ref={dialogRef}
      className="manager-free-wheel-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClose={(event) => {
        // An earlier effect cleanup can queue a close event before a StrictMode reopen.
        if (!event.currentTarget.open) onDismiss();
      }}
    >
      <div className="manager-free-wheel-content">
        <header>
          <button
            ref={returnRef}
            type="button"
            className="manager-button secondary"
            onClick={onDismiss}
          >
            <ArrowLeft aria-hidden="true" /> Về trang chủ
          </button>
          <h1 id={titleId}>Vòng quay tự do</h1>
          <p>Chọn ngẫu nhiên. Không ảnh hưởng đến lượt khách, điểm hay quà.</p>
        </header>

        {editing ? (
          <form className="manager-free-wheel-editor" onSubmit={save}>
            <label htmlFor={inputId}>Danh sách lựa chọn</label>
            <p id={hintId}>
              Từ 2 đến {FREE_WHEEL_MAX_OPTIONS} mục khác nhau, mỗi dòng một mục. Không nhập thông
              tin riêng tư của khách.
            </p>
            <textarea
              id={inputId}
              rows={6}
              placeholder={"An\nBình\nHuy"}
              value={draft}
              maxLength={FREE_WHEEL_MAX_OPTIONS * (FREE_WHEEL_MAX_LABEL_LENGTH + 1)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${hintId} ${errorId}` : hintId}
              onChange={(event) => {
                setDraft(event.target.value);
                setError("");
              }}
            />
            {error && (
              <p className="manager-free-wheel-error" id={errorId} role="alert">
                {error}
              </p>
            )}
            <div className="manager-free-wheel-actions">
              <button className="manager-button primary" type="submit">
                Lưu danh sách
              </button>
              {options.length > 0 && (
                <button
                  className="manager-button secondary"
                  type="button"
                  onClick={() => {
                    setDraft(options.join("\n"));
                    setError("");
                    setEditing(false);
                  }}
                >
                  Hủy sửa
                </button>
              )}
            </div>
          </form>
        ) : (
          <>
            <WheelFace options={options} rotation={rotation} spinning={spinning} />
            <p className="manager-free-wheel-result" role="status">
              {spinning ? (
                "Đang quay…"
              ) : winner ? (
                <>
                  Kết quả: <strong>{winner}</strong>
                </>
              ) : (
                `${options.length} lựa chọn · cơ hội bằng nhau`
              )}
            </p>
            <div className="manager-free-wheel-actions">
              <button
                className="manager-button primary"
                type="button"
                disabled={spinning}
                onClick={spin}
              >
                {winner ? "Quay lại" : "Quay"}
              </button>
              <button
                className="manager-button secondary"
                type="button"
                disabled={spinning}
                onClick={() => setEditing(true)}
              >
                <PencilLine aria-hidden="true" /> Sửa danh sách
              </button>
            </div>
          </>
        )}
        {storageFailed && (
          <p className="manager-free-wheel-error" role="status">
            Không lưu được trên thiết bị. Danh sách chỉ giữ trong phiên này.
          </p>
        )}
      </div>
    </dialog>
  );
}

function WheelFace({
  options,
  rotation,
  spinning,
}: {
  options: string[];
  rotation: number;
  spinning: boolean;
}) {
  const angle = 360 / options.length;
  const background = `conic-gradient(${options
    .map(
      (_, index) =>
        `${colors[index % colors.length]} ${index * angle}deg ${(index + 1) * angle}deg`,
    )
    .join(", ")})`;

  return (
    <div className="manager-free-wheel-face" aria-hidden="true">
      <div className="manager-free-wheel-pointer" />
      <div
        className="manager-free-wheel-disc"
        data-spinning={spinning}
        style={
          {
            background,
            transform: `rotate(${rotation}deg)`,
            "--wheel-spin-ms": `${FREE_WHEEL_SPIN_MS}ms`,
          } as CSSProperties
        }
      >
        <svg viewBox="0 0 240 240" focusable="false">
          {options.map((option, index) => {
            const center = wheelSliceCenter(index, options.length);
            const characters = Array.from(option);
            const label = characters.length > 10 ? `${characters.slice(0, 9).join("")}…` : option;
            return (
              <g key={option} transform={`rotate(${center} 120 120)`}>
                <text x="120" y="49" transform={`rotate(${center <= 180 ? -90 : 90} 120 49)`}>
                  {label}
                </text>
              </g>
            );
          })}
          <circle cx="120" cy="120" r="14" fill="#fff" />
          <circle cx="120" cy="120" r="6" fill="#d19b35" />
        </svg>
      </div>
    </div>
  );
}
