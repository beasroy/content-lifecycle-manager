import { useState, type SubmitEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { PageLoading } from "../components/PageLoading";
import { PasswordInput } from "../components/PasswordInput";
import { roleStoryFromSlug } from "../lib/roleStories";

export function SignupPage() {
  const { signup, user, isLoading } = useAuth();
  const navigate = useNavigate();
  const story = roleStoryFromSlug("creator");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (isLoading) return <PageLoading />;
  if (user) return <Navigate to={user.role === "admin" ? "/admin" : "/"} replace />;

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await signup({ name: name.trim(), email: email.trim(), password });
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Signup failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell story={story} mode="signup">
      <div className="auth-form-enter">
        <h1 className="font-display text-3xl tracking-tight text-ink">
          Create your creator account
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Self-serve signup is for creators only. Marketing, brand, compliance, and
          admin accounts are provisioned by an admin.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Name</span>
            <input
              type="text"
              autoComplete="name"
              required
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Email</span>
            <input
              type="email"
              autoComplete="email"
              required
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <PasswordInput
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            hint="At least 8 characters"
          />

          {error && (
            <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
          )}

          <button
            type="submit"
            className="btn w-full rounded-full py-2.5 text-white hover:opacity-90"
            disabled={pending}
            style={{ backgroundColor: story.accent }}
          >
            {pending ? "Creating…" : "Create account"}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
