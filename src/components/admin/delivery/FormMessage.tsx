import type { FormState } from "@/app/admin/delivery/actions";

/** The saved or error message at the top of a form. */
export function FormMessage({ state }: { state: FormState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <div
      role={state.status === "error" ? "alert" : "status"}
      className={`border-l-2 bg-navy-soft px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
    >
      {state.message}
    </div>
  );
}
