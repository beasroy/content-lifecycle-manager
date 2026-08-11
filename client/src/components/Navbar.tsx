import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ROLE_STORIES } from "../lib/roleStories";
import { roleLabel } from "../types";

type NavbarProps = {
  variant?: "landing" | "app" | "auth";
};

export function Navbar({ variant = "landing" }: NavbarProps) {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const dark = variant === "landing";
  const onAdmin = location.pathname.startsWith("/admin");
  const onCampaigns = location.pathname.startsWith("/campaigns");
  const onMarketing = location.pathname.startsWith("/review/marketing");
  const onBrand = location.pathname.startsWith("/review/brand");
  const onCompliance = location.pathname.startsWith("/review/compliance");

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  async function handleLogout() {
    // Navigate away *before* clearing the user, not after. If a protected
    // route is still mounted when `user` goes null, its RequireAuth guard
    // re-renders on that same state change and fires its own redirect to
    // /login — with `state: { from: <the route we're leaving} }`, the same
    // mechanism meant for "your session expired, come back here after
    // logging in". That races this navigate() and can win it, leaving a
    // stale `from` sitting in history state that then hijacks whichever
    // login happens next — even into a completely different role — since
    // RequireAuth on that stale target only rejects it (wrong role) and
    // falls back to "/". Navigating first unmounts the guarded route before
    // `user` ever changes, so it never gets a chance to fire.
    navigate("/");
    await logout();
  }

  const navSurface = dark
    ? "border-transparent bg-transparent"
    : variant === "app"
      ? "border-line bg-paper/90"
      : "border-line/60 bg-paper/80";

  return (
    <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${navSurface}`}>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
        <Link
          to="/"
          className={`group flex items-center gap-2.5 font-display text-xl font-bold tracking-tight no-underline ${
            dark ? "text-white" : "text-ink"
          }`}
        >
          <span
            className={`size-2.5 rounded-[3px] bg-gradient-to-br from-teal to-accent transition group-hover:scale-110 ${
              dark
                ? "shadow-[0_0_0_3px_rgba(255,255,255,0.15)]"
                : "shadow-[0_0_0_3px_rgba(31,111,91,0.15)]"
            }`}
            aria-hidden
          />
          Lifecycle
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3" aria-label="Primary">
          {isLoading ? (
            <span className={`text-sm ${dark ? "text-white/60" : "text-ink-soft"}`}>…</span>
          ) : user ? (
            <>
              {user.role === "admin" && !onAdmin && (
                <Link
                  to="/admin"
                  className={`text-sm font-medium no-underline ${
                    dark ? "text-white/85 hover:text-white" : "text-ink hover:text-teal"
                  }`}
                >
                  Admin
                </Link>
              )}
              {(user.role === "creator" || user.role === "admin") && !onCampaigns && (
                <Link
                  to="/campaigns"
                  className={`text-sm font-medium no-underline ${
                    dark ? "text-white/85 hover:text-white" : "text-ink hover:text-teal"
                  }`}
                >
                  Campaigns
                </Link>
              )}
              {user.role === "marketing_reviewer" && !onMarketing && (
                <Link
                  to="/review/marketing"
                  className={`text-sm font-medium no-underline ${
                    dark ? "text-white/85 hover:text-white" : "text-ink hover:text-teal"
                  }`}
                >
                  Review queue
                </Link>
              )}
              {user.role === "brand_reviewer" && !onBrand && (
                <Link
                  to="/review/brand"
                  className={`text-sm font-medium no-underline ${
                    dark ? "text-white/85 hover:text-white" : "text-ink hover:text-teal"
                  }`}
                >
                  Review queue
                </Link>
              )}
              {user.role === "compliance_reviewer" && !onCompliance && (
                <Link
                  to="/review/compliance"
                  className={`text-sm font-medium no-underline ${
                    dark ? "text-white/85 hover:text-white" : "text-ink hover:text-teal"
                  }`}
                >
                  Review queue
                </Link>
              )}
              <div className="hidden items-center gap-2.5 sm:flex">
                <div className="text-right leading-tight">
                  <p className={`text-sm font-semibold ${dark ? "text-white" : "text-ink"}`}>
                    {user.name}
                  </p>
                  <p className={`text-xs ${dark ? "text-white/55" : "text-ink-soft"}`}>
                    {user.email}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide ${
                    dark ? "bg-white/15 text-white" : "bg-teal/10 text-teal"
                  }`}
                >
                  {roleLabel(user.role)}
                </span>
              </div>
              <button
                type="button"
                className={
                  dark
                    ? "btn rounded-full border border-white/30 bg-transparent text-white hover:bg-white/10"
                    : "btn btn-ghost"
                }
                onClick={handleLogout}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/signup"
                className={`hidden text-sm font-medium no-underline sm:inline ${
                  dark ? "text-white/80 hover:text-white" : "text-ink hover:text-accent-deep"
                }`}
              >
                Sign up
              </Link>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  className={
                    dark
                      ? "btn rounded-full bg-white px-4 py-2 font-semibold text-ink hover:bg-mist"
                      : "btn btn-primary"
                  }
                  aria-expanded={open}
                  aria-haspopup="menu"
                  aria-controls={menuId}
                  onClick={() => setOpen((v) => !v)}
                >
                  Log in
                  <span className="text-[0.7rem] opacity-80" aria-hidden>
                    ▾
                  </span>
                </button>

                {open && (
                  <div
                    id={menuId}
                    role="menu"
                    className="absolute right-0 z-40 mt-2 w-64 origin-top-right animate-[menuIn_0.18s_ease] overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-lift)]"
                  >
                    <p className="border-b border-line px-3.5 py-2.5 text-[0.7rem] font-medium uppercase tracking-[0.12em] text-ink-soft">
                      Continue as
                    </p>
                    {ROLE_STORIES.map((story) => (
                      <Link
                        key={story.slug}
                        role="menuitem"
                        to={`/login?as=${story.slug}`}
                        onClick={() => setOpen(false)}
                        className="flex w-full flex-col gap-0.5 border-b border-line px-3.5 py-2.5 text-left no-underline last:border-b-0 hover:bg-mist"
                      >
                        <span className="text-sm font-semibold text-ink">
                          {story.navLabel}
                        </span>
                        <span className="text-xs text-ink-soft">{story.beats[0]}</span>
                      </Link>
                    ))}
                    <div className="border-t border-line bg-mist/60 px-3.5 py-2.5">
                      <Link
                        to="/login?as=creator"
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className="text-xs font-semibold text-teal no-underline hover:underline"
                      >
                        Open login →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
