"use client";

import { type ReactNode, createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { payAction, stepAction, undoAction } from "@/app/admin/orders/actions";
import { buttonClass } from "@/components/ui/primitives";
import { PAYMENT_LABELS, PAYMENT_METHODS } from "@/lib/admin/order-labels";
import type { StepResult } from "@/lib/admin/order-editor";

/**
 * The order board's one-tap buttons. Every tap shows what happened in a bar
 * at the bottom of the screen with an Undo button, for 10 seconds. The bar
 * lives above the order cards, since a card moves to another tab as soon as
 * its step is done.
 */

const UNDO_SECONDS = 10;
type Last = { message: string; error: boolean; undo?: { orderId: string; revisionId: number } };
type Run = (action: () => Promise<StepResult>, undoable?: boolean) => void;

const BoardContext = createContext<{ run: Run; pending: boolean } | null>(null);

function useBoard() {
  const board = useContext(BoardContext);
  if (!board) throw new Error("Order buttons must be inside <Board>.");
  return board;
}

export function Board({ children }: { children: ReactNode }) {
  const [last, setLast] = useState<Last | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const run: Run = (action, undoable = true) =>
    startTransition(async () => {
      const result = await action();
      clearTimeout(timer.current);
      setLast(
        result.ok
          ? { message: result.message, error: false, undo: undoable ? { orderId: result.order.id, revisionId: result.revisionId } : undefined }
          : { message: result.error, error: true },
      );
      timer.current = setTimeout(() => setLast(null), UNDO_SECONDS * 1000);
    });

  return (
    <BoardContext value={{ run, pending }}>
      {children}
      {/* Always in the page, so screen readers hear each message. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-4">
        <div role="status" aria-live="polite" className="mx-auto max-w-2xl">
          {last && (
            <div
              className={`pointer-events-auto flex flex-wrap items-center justify-between gap-4 border-l-4 bg-navy-soft px-5 py-4 shadow-lg ${last.error ? "border-red" : "border-gold"}`}
            >
              <p className={`font-semibold ${last.error ? "text-red-soft" : "text-cream"}`}>{last.message}</p>
              {last.undo && (
                <button
                  type="button"
                  className={buttonClass("secondary")}
                  disabled={pending}
                  onClick={() => {
                    const { orderId, revisionId } = last.undo!;
                    run(() => undoAction(orderId, revisionId), false);
                  }}
                >
                  Undo
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </BoardContext>
  );
}

/** The big button for an order's next step. */
export function StepButton({ orderId, from, label, title }: { orderId: string; from: string; label: string; title: string }) {
  const { run, pending } = useBoard();
  return (
    <button
      type="button"
      className={buttonClass("primary", "w-full sm:w-auto")}
      disabled={pending}
      aria-label={`${label}: ${title}`}
      onClick={() => run(() => stepAction(orderId, from))}
    >
      {label}
    </button>
  );
}

/** "Mark paid", then one tap for how. */
export function PayButtons({ orderId, title }: { orderId: string; title: string }) {
  const { run, pending } = useBoard();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className={buttonClass("secondary", "w-full sm:w-auto")} onClick={() => setOpen(true)} aria-label={`Mark paid: ${title}`}>
        Mark paid
      </button>
    );
  return (
    <fieldset className="w-full">
      <legend className="label-caps text-[0.75rem]">Paid how?</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {PAYMENT_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            className={buttonClass("secondary", "px-5")}
            disabled={pending}
            aria-label={`Paid by ${PAYMENT_LABELS[m].toLowerCase()}: ${title}`}
            onClick={() => run(() => payAction(orderId, m))}
          >
            {PAYMENT_LABELS[m]}
          </button>
        ))}
        <button type="button" className="min-h-12 px-3 text-sm underline decoration-gold underline-offset-4" onClick={() => setOpen(false)}>
          Not now
        </button>
      </div>
    </fieldset>
  );
}
