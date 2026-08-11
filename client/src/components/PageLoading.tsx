/**
 * Generic page-level loading placeholder. Callers fetching real data should
 * pass a `label` that describes what's loading — "Checking your session…" is
 * only correct for the auth probe itself (`RequireAuth`, and the pre-redirect
 * check on the login/signup pages); leaving the default in place elsewhere
 * misleadingly implies every data fetch is an auth check.
 */
export function PageLoading({ label = "Loading…" }: { label?: string }) {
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
