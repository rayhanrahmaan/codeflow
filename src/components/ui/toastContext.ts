/** Toast notifications: the context object and the `useToast` hook. */
import { createContext, useContext } from "react";

/** Color/icon of a toast. */
export type ToastTone = "success" | "error" | "info";

/** One visible toast. */
export interface ToastMessage {
  id: number;
  tone: ToastTone;
  message: string;
}

/** Function that shows a toast for 2.5 seconds. */
export type ShowToast = (message: string, tone?: ToastTone) => void;

/** How long a toast stays visible. */
export const TOAST_DURATION_MS = 2500;

/** Context provided by ToastProvider; a no-op outside the provider. */
export const ToastContext = createContext<ShowToast>(() => {});

/** Returns the function that shows a toast. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}
