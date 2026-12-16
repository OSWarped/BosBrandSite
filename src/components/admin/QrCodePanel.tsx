"use client";

import { useActionState } from "react";
import { type QrState, setProductQrCode } from "@/app/admin/products/actions";
import { TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: QrState = { status: "idle" };

/** Sets the code before it goes live. Once live there's no form: the page only shows it. */
export function QrCodeForm({ slug, suggested }: { slug: string; suggested: string }) {
  const [state, action, pending] = useActionState(setProductQrCode.bind(null, slug), initialState);
  return (
    <form action={action} className="space-y-4">
      {state.status !== "idle" && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`text-sm font-semibold ${state.status === "error" ? "text-red-soft" : "text-cream"}`}
        >
          {state.message}
        </p>
      )}
      <TextField
        id="qrCode"
        label="QR code"
        required
        defaultValue={suggested}
        maxLength={40}
        autoCapitalize="none"
        spellCheck={false}
        hint="Lowercase letters, numbers and dashes. It becomes the link /p/<code>."
      />
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Saving…" : "Save QR code"}
      </button>
    </form>
  );
}
