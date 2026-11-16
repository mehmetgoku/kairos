import { useEffect, useRef, useSyncExternalStore } from "react";
import { answerConfirm, getConfirm, subscribeConfirm } from "../lib/confirm";
import { Icon } from "./Icon";

/** Renders the pending confirmation (if any). Mounted once at the app root. */
export function ConfirmHost() {
  const req = useSyncExternalStore(subscribeConfirm, getConfirm);
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (req && !d.open) {
      d.showModal();
      cancelRef.current?.focus(); // safe default: Enter does not delete
    }
    if (!req && d.open) d.close();
  }, [req]);

  return (
    <dialog
      ref={ref}
      className="confirm"
      onCancel={(e) => {
        e.preventDefault(); // Escape
        answerConfirm(false);
      }}
      onClick={(e) => {
        if (e.target === ref.current) answerConfirm(false); // click on the backdrop
      }}
    >
      {req && (
        <div className="confirm-body" role="alertdialog" aria-modal="true" aria-label={req.title ?? req.message}>
          <div className={req.danger ? "confirm-icon danger" : "confirm-icon"}><Icon name={req.danger ? "trash" : "check"} size={22} /></div>
          {req.title && <h2>{req.title}</h2>}
          <p>{req.message}</p>
          <div className="confirm-actions">
            <button ref={cancelRef} type="button" className="btn" onClick={() => answerConfirm(false)}>{req.cancelLabel}</button>
            <button type="button" className={req.danger ? "btn danger-solid" : "btn primary"} onClick={() => answerConfirm(true)}>{req.confirmLabel}</button>
          </div>
        </div>
      )}
    </dialog>
  );
}
