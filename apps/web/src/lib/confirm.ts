/**
 * In-app confirmation dialog. The browser's confirm() does not work inside the Mac app's web view
 * (it returns false without showing anything), so destructive actions ask through this instead.
 */
export interface ConfirmRequest {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  title?: string;
  danger?: boolean;
}

interface Pending extends ConfirmRequest {
  resolve: (ok: boolean) => void;
}

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const subscribeConfirm = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const getConfirm = () => current;

export function confirmAction(req: ConfirmRequest): Promise<boolean> {
  current?.resolve(false); // a newer question replaces an unanswered one
  return new Promise((resolve) => {
    current = { ...req, resolve };
    emit();
  });
}

export function answerConfirm(ok: boolean) {
  const c = current;
  current = null;
  emit();
  c?.resolve(ok);
}

/** Convenience for destructive actions: the caller supplies translated texts. */
export const confirmDelete = (message: string, confirmLabel: string, cancelLabel: string, title?: string) =>
  confirmAction({ message, confirmLabel, cancelLabel, title, danger: true });
