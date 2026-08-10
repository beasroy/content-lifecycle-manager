/**
 * Shown while the `/auth/me` session probe is in flight. Kept as its own
 * component because the auth pages and the route guard all need the same
 * placeholder, and they must agree — any mismatch shows up as a visible jump
 * between "checking" and the resolved page.
 */
export function PageLoading({ label = "Checking your session…" }: { label?: string }) {
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-ink-soft"
      role="status"
      aria-live="polite"
    >
      <span
        className="size-6 animate-spin rounded-full border-2 border-line border-t-ink-soft motion-reduce:animate-none"
        aria-hidden
      />
      <p className="text-sm">{label}</p>
    </div>
  );
}
