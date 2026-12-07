/** ToastProvider: renders toasts bottom-right; each disappears after 2.5 s. */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { CircleCheck, CircleX, Info, X } from "lucide-react";
import { TOAST_DURATION_MS, ToastContext, type ToastMessage, type ToastTone } from "./toastContext";
import { glow } from "./uiClasses";

const TONE_STYLES: Record<ToastTone, { color: string; icon: ReactNode }> = {
  success: { color: "var(--color-ok)", icon: <CircleCheck size={18} aria-hidden /> },
  error: { color: "var(--color-err)", icon: <CircleX size={18} aria-hidden /> },
  info: { color: "var(--color-tac)", icon: <Info size={18} aria-hidden /> },
};

/** Wrap the app in this to make `useToast()` work. */
export default function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = nextId.current++;
      // Keep at most three toasts on screen.
      setToasts((current) => [...current.slice(-2), { id, tone, message }]);
      setTimeout(() => dismiss(id), TOAST_DURATION_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-[100] flex flex-col items-end gap-2"
      >
        {toasts.map((toast) => {
          const style = TONE_STYLES[toast.tone];
          return (
            <div
              key={toast.id}
              role="status"
              className="pointer-events-auto flex max-w-sm animate-toast-in items-center gap-3 rounded-xl border border-line-strong bg-raised/95 py-2.5 pr-2 pl-3.5 text-sm text-ink shadow-2xl shadow-black/50 light:shadow-lg light:shadow-slate-900/10 backdrop-blur"
              style={{ boxShadow: glow(style.color, 24) }}
            >
              <span style={{ color: style.color }} className="flex">
                {style.icon}
              </span>
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="rounded-md p-1 text-ink-3 hover:bg-hover hover:text-ink"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
