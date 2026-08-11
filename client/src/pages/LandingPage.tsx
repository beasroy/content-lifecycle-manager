import { Link } from "react-router-dom";
import { Navbar } from "../components/Navbar";
import { useAuth } from "../auth/AuthContext";
import { ROLE_STORIES } from "../lib/roleStories";
import { homeForRole } from "../types";

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-ink">
      <Navbar variant="landing" />
      <main className="relative flex min-h-[calc(100vh-4.25rem)] flex-1 flex-col overflow-hidden">
        {/* Full-bleed atmospheric plane */}
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_70%_at_70%_20%,#1f6f5b_0%,transparent_55%),radial-gradient(ellipse_55%_45%_at_15%_75%,#16352a_0%,transparent_55%),linear-gradient(160deg,#07120e_0%,#10231c_45%,#16352a_100%)]" />
          <div className="landing-grid absolute inset-0 opacity-[0.14]" />
          <div className="landing-orb landing-orb--a absolute -right-24 top-10 size-[28rem] rounded-full bg-teal/30 blur-3xl" />
          <div className="landing-orb landing-orb--b absolute -left-16 bottom-[-4rem] size-[20rem] rounded-full bg-teal/15 blur-3xl" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-5 pb-16 pt-10 sm:pb-20 sm:pt-16">
          <p className="landing-rise font-display text-[clamp(3rem,12vw,6.5rem)] font-bold leading-[0.9] tracking-[-0.04em] text-white">
            Lifecycle
          </p>
          <h1 className="landing-rise landing-rise--2 mt-5 max-w-[16ch] font-display text-[clamp(1.35rem,3.2vw,2.15rem)] font-medium leading-snug tracking-tight text-white/90">
            Campaign review, without the rubber stamps.
          </h1>
          <p className="landing-rise landing-rise--3 mt-4 max-w-[40ch] text-base leading-relaxed text-white/65 sm:text-lg">
            Creators package ads. Marketing clears each piece. Brand and compliance
            sign off the finished campaign once.
          </p>

          <div className="landing-rise landing-rise--4 mt-8 flex flex-wrap items-center gap-3">
            {user ? (
              <Link
                to={homeForRole(user.role)}
                className="btn rounded-full bg-white px-6 py-3 text-base font-semibold text-ink no-underline hover:bg-mist"
              >
                {user.role === "admin"
                  ? "Open admin"
                  : user.role === "creator"
                    ? "Open campaigns"
                    : user.role === "marketing_reviewer"
                      ? "Open review queue"
                      : `Continue as ${user.name}`}
              </Link>
            ) : (
              <>
                <Link
                  to="/signup"
                  className="btn rounded-full bg-white px-6 py-3 text-base font-semibold text-ink no-underline hover:bg-mist"
                >
                  Create creator account
                </Link>
                <Link
                  to="/login?as=creator"
                  className="btn rounded-full border border-white/35 bg-transparent px-6 py-3 text-base font-semibold text-white no-underline hover:border-white hover:bg-white/10"
                >
                  Log in as Creator
                </Link>
              </>
            )}
          </div>

          {!user && (
            <div className="landing-rise landing-rise--5 mt-12 flex flex-wrap gap-2 border-t border-white/15 pt-6">
              <span className="mr-2 self-center text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                Roles
              </span>
              {ROLE_STORIES.filter((r) => r.role !== "admin").map((r) => (
                <Link
                  key={r.slug}
                  to={`/login?as=${r.slug}`}
                  className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/80 no-underline transition hover:border-white/50 hover:bg-white/10 hover:text-white"
                >
                  {r.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
