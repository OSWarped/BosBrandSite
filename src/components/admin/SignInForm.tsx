"use client";

import { useActionState } from "react";
import { type SignInState, signIn } from "@/app/admin/actions";
import { TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initial: SignInState = { status: "idle" };

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="space-y-6">
      {state.status === "error" && (
        <p role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft">
          {state.message}
        </p>
      )}
      <TextField
        id="username"
        label="Username"
        required
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={state.username}
        key={state.username}
      />
      <TextField id="password" label="Password" type="password" required autoComplete="current-password" />
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
