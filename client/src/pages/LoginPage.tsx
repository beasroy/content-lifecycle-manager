import { useEffect, useState, type SubmitEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { PageLoading } from "../components/PageLoading";
import { PasswordInput } from "../components/PasswordInput";
import { roleStoryFromSlug } from "../lib/roleStories";

export function LoginPage() {
  const { login, user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const story = roleStoryFromSlug(params.get("as"));

  // Fields always start empty — this is a real login form, not a demo shortcut.
  // Trying the seed accounts is a deliberate, separate action (the button below).
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"form" | "demo" | null>(null);

  // Switching role tab shouldn't carry a half-typed attempt or a stale error
  // from the previous role across.
  useEffect(() => {
    setEmail("");
    setPassword("");
    setError(null);
  }, [story.slug]);

  const from = (location.state as { from?: string } | null)?.from;
  const landingFor = (role: string) => from ?? (role === "admin" ? "/admin" : "/");

  if (isLoading) return <PageLoading />;
  if (user) return <Navigate to={landingFor(user.role)} replace />;

  async function attempt(withEmail: string, withPassword: string, kind: "form" | "demo") {
    setError(null);
    setPending(kind);
    try {
      const next = await login(withEmail.trim(), withPassword);
      navigate(landingFor(next.role), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the server — is the API running?"
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <AuthShell story={story} mode="login" onSelectRole={(slug) => setParams({ as: slug })}>
      <div key={story.slug} className="auth-form-enter">
        <h1 className="font-display text-3xl tracking-tight text-ink">
          Log in as {story.label}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Enter your credentials, or jump straight in with the {story.label.toLowerCase()}{" "}
          demo account.
        </p>

        {/* One-click demo sign-in, kept clearly separate from the real form so
            nobody submits seed credentials by accident. */}
        <button
          type="button"
          onClick={() => attempt(story.email, story.password, "demo")}
          disabled={pending !== null}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border-2 border-dashed border-line px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-ink/40 hover:bg-mist disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === "demo" ? (
            "Signing in…"
          ) : (
            <>
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: story.accent }}
                aria-hidden
              />
              Demo login as {story.label}
            </>
          )}
        </button>

        <div className="my-6 flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          <span className="text-xs font-medium uppercase tracking-wide text-ink-soft">
            or use your account
          </span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <form
          onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
            e.preventDefault();
            void attempt(email, password, "form");
          }}
          className="space-y-4"
        >
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Email</span>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              required
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <PasswordInput
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            placeholder="Your password"
          />

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn w-full rounded-full py-2.5 text-white hover:opacity-90"
            disabled={pending !== null}
            style={{ backgroundColor: story.accent }}
          >
            {pending === "form" ? "Signing in…" : `Continue as ${story.label}`}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
