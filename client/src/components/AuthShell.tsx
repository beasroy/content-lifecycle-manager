import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "./Navbar";
import type { RoleStory } from "../lib/roleStories";
import { ROLE_STORIES } from "../lib/roleStories";

type AuthShellProps = {
  story: RoleStory;
  mode: "login" | "signup";
  children: ReactNode;
  onSelectRole?: (slug: string) => void;
};

export function AuthShell({ story, mode, children, onSelectRole }: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar variant="auth" />
      <main className="grid flex-1 lg:grid-cols-2">
        <section
          className="auth-panel relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:justify-between"
          style={{ background: story.wash }}
          aria-label={`${story.label} overview`}
        >
          <div className="auth-panel__grain" aria-hidden />
          <div className="auth-panel__orb" aria-hidden />

          <div className="relative z-10 flex flex-1 flex-col justify-between p-10 xl:p-14">
            <div>
              <p
                className="mb-4 text-xs font-semibold uppercase tracking-[0.22em] opacity-80"
                style={{ color: "rgba(255,255,255,0.85)" }}
              >
                {story.eyebrow}
              </p>
              <h2
                key={story.slug + "-title"}
                className="auth-panel__title font-display text-4xl leading-[1.1] tracking-tight xl:text-5xl"
              >
                {story.title}
              </h2>
              <p
                key={story.slug + "-body"}
                className="auth-panel__body mt-5 max-w-md text-base leading-relaxed text-white/75"
              >
                {story.body}
              </p>
            </div>

            <ul className="auth-panel__beats mt-10 space-y-3">
              {story.beats.map((beat, i) => (
                <li
                  key={beat}
                  className="auth-panel__beat flex items-start gap-3 text-sm text-white/90"
                  style={{ animationDelay: `${120 + i * 80}ms` }}
                >
                  <span
                    className="mt-1.5 size-1.5 shrink-0 rounded-full bg-white"
                    aria-hidden
                  />
                  {beat}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative z-10 border-t border-white/15 px-10 py-5 text-xs text-white/55 xl:px-14">
            Lifecycle · role-shaped review for campaigns & ads
          </div>
        </section>

        <section className="relative flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14 xl:px-20">
          <div className="mx-auto w-full max-w-md">
            {mode === "login" && onSelectRole && (
              <div className="mb-8 flex flex-wrap gap-2" role="tablist" aria-label="Choose role">
                {ROLE_STORIES.map((r) => {
                  const active = r.slug === story.slug;
                  return (
                    <button
                      key={r.slug}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onSelectRole(r.slug)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-ink text-white"
                          : "bg-mist text-ink-soft hover:bg-line hover:text-ink"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Mobile-only role blurb (desktop has the left panel) */}
            <div
              className="mb-6 rounded-2xl p-4 text-white lg:hidden"
              style={{ background: story.wash }}
            >
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-white/70">
                {story.eyebrow}
              </p>
              <p className="mt-1 font-display text-xl leading-snug">{story.title}</p>
            </div>

            {children}

            <p className="mt-8 text-center text-sm text-ink-soft">
              {mode === "login" ? (
                <>
                  New here?{" "}
                  <Link to="/signup" className="font-semibold text-teal no-underline hover:underline">
                    Create a creator account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <Link
                    to="/login?as=creator"
                    className="font-semibold text-teal no-underline hover:underline"
                  >
                    Log in
                  </Link>
                </>
              )}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
