import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

/** A single native top-layer workspace: browser focus containment and inert background. */
export default function AdminDialog({ title, context, screen, busy, close, children }: {
  title: string; context: string; screen: string; busy: boolean; close: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    body.current?.scrollTo?.(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [screen]);
  return <dialog className="admin-dialog" ref={dialog} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <header className="admin-dialog-heading"><div><p className="admin-muted">{context}</p><h2 id={titleId} tabIndex={-1} ref={heading}>{title}</h2></div>
      <button type="button" className="admin-button" disabled={busy} onClick={close} aria-label="Close workspace">Close</button></header>
    <div className="admin-dialog-body" ref={body} aria-busy={busy}>
      <fieldset className="admin-dialog-content" disabled={busy}>{children}</fieldset>
    </div>
  </dialog>;
}
