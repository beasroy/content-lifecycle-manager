import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import * as campaignsApi from "../api/campaigns";
import { Navbar } from "../components/Navbar";
import { StatusBadge, isRejectedDraft, rejectedByLabel } from "../components/StatusBadge";
import { PageLoading } from "../components/PageLoading";
import type { Campaign } from "../types/content";

type Tab = "draft" | "marketing" | "brand" | "compliance" | "approved";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "draft", label: "Draft" },
  { id: "marketing", label: "Marketing review" },
  { id: "brand", label: "Brand review" },
  { id: "compliance", label: "Compliance review" },
  { id: "approved", label: "Approved" },
];

function initials(title: string) {
  return (
    title
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "CP"
  );
}

function formatWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Draft campaigns with an ad actively awaiting marketing's decision. Not the
 * same as "not every ad is approved yet" — an ad the creator added but hasn't
 * submitted is still just DRAFT, and shouldn't pull the whole campaign into
 * this bucket before marketing has anything to actually review.
 */
function isMarketingReview(c: Campaign) {
  return c.status === "DRAFT" && c.aggregate.pendingMarketingAds > 0;
}

function bucketFor(c: Campaign): Tab {
  if (c.status === "APPROVED") return "approved";
  if (c.status === "PENDING_COMPLIANCE_REVIEW") return "compliance";
  if (c.status === "PENDING_BRAND_REVIEW") return "brand";
  if (isMarketingReview(c)) return "marketing";
  return "draft";
}

export function CampaignsPage() {
  const { user } = useAuth();
  // Admin lands on this same page, but the server returns every campaign
  // across every agency for them (see workflow.assertCanRead) — this isn't a
  // second page, it's an oversight view of the one page.
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState<Tab>("draft");

  const query = useQuery({
    queryKey: ["campaigns"],
    queryFn: campaignsApi.listCampaigns,
  });

  const campaigns = query.data ?? [];

  const buckets = useMemo(() => {
    const draft: Campaign[] = [];
    const marketing: Campaign[] = [];
    const brand: Campaign[] = [];
    const compliance: Campaign[] = [];
    const approved: Campaign[] = [];

    for (const c of campaigns) {
      const b = bucketFor(c);
      if (b === "draft") draft.push(c);
      else if (b === "marketing") marketing.push(c);
      else if (b === "brand") brand.push(c);
      else if (b === "compliance") compliance.push(c);
      else approved.push(c);
    }

    const byUpdated = (a: Campaign, b: Campaign) => {
      const ta = new Date(a.updatedAt ?? a.createdAt ?? 0).getTime();
      const tb = new Date(b.updatedAt ?? b.createdAt ?? 0).getTime();
      return tb - ta;
    };

    return {
      draft: draft.sort(byUpdated),
      marketing: marketing.sort(byUpdated),
      brand: brand.sort(byUpdated),
      compliance: compliance.sort(byUpdated),
      approved: approved.sort(byUpdated),
    };
  }, [campaigns]);

  const visible = buckets[tab];

  if (query.isPending) return <PageLoading label="Loading campaigns…" />;

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-7xl px-5 pt-6 pb-16 sm:px-8">
        <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal">
              {isAdmin ? "Operations" : "Creator"}
            </p>
            <h1 className="mt-1 font-display text-3xl tracking-tight text-ink">
              {isAdmin ? "All campaigns" : "Campaigns"}
            </h1>
            {isAdmin && (
              <p className="mt-1 text-sm text-ink-soft">
                Every campaign, across every agency — read-only oversight, not a
                content-authoring view.
              </p>
            )}
          </div>
          {/* Admin can technically create content too, but this page is their
              oversight view across every creator's work — the primary CTA
              belongs to creators, not here. */}
          {!isAdmin && (
            <Link
              to="/campaigns/new"
              className="btn rounded-full bg-ink px-5 py-2.5 text-white no-underline hover:bg-teal"
            >
              New campaign
            </Link>
          )}
        </header>

        <div
          role="tablist"
          aria-label="Campaign status"
          className="mb-5 flex flex-wrap items-center gap-1 border-b border-line"
        >
          {TABS.map((t) => {
            const count = buckets[t.id].length;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition ${
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-ink-soft hover:text-ink"
                }`}
              >
                {t.label}
                <span
                  className={`rounded-full px-2 py-0.5 text-[0.7rem] font-bold tabular-nums ${
                    active ? countTone(t.id) : "bg-mist text-ink-soft"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {query.isError && (
          <p className="mb-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {query.error instanceof ApiError
              ? query.error.message
              : "Failed to load campaigns"}
          </p>
        )}

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
            <p className="font-display text-xl text-ink">{emptyTitle(tab)}</p>
            <p className="mt-2 text-sm text-ink-soft">{emptyHint(tab)}</p>
            {tab === "draft" && !isAdmin && (
              <Link
                to="/campaigns/new"
                className="btn mt-6 inline-flex rounded-full bg-ink px-5 text-white no-underline hover:bg-teal"
              >
                Create your first campaign
              </Link>
            )}
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((c) => (
              <li key={c.id}>
                <CampaignRow campaign={c} tab={tab} showCreator={isAdmin} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function countTone(tab: Tab): string {
  if (tab === "approved") return "bg-teal/15 text-teal";
  if (tab === "compliance") return "bg-emerald-600/15 text-emerald-800";
  if (tab === "brand") return "bg-sky-500/15 text-sky-800";
  if (tab === "marketing") return "bg-amber-400/90 text-amber-950";
  return "bg-mist text-ink";
}

function emptyTitle(tab: Tab): string {
  if (tab === "draft") return "No draft campaigns";
  if (tab === "marketing") return "Nothing in marketing review";
  if (tab === "brand") return "Nothing in brand review";
  if (tab === "compliance") return "Nothing in compliance review";
  return "No approved campaigns yet";
}

function emptyHint(tab: Tab): string {
  if (tab === "draft") {
    return "Create a campaign, assign a review agency, then add ads.";
  }
  if (tab === "marketing") {
    return "Campaigns with ads still clearing marketing show up here.";
  }
  if (tab === "brand") {
    return "Submitted packages awaiting brand sign-off appear here.";
  }
  if (tab === "compliance") {
    return "Packages brand has cleared, awaiting the final compliance sign-off.";
  }
  return "Campaigns that finish compliance land here.";
}

function CampaignRow({
  campaign: c,
  tab,
  showCreator,
}: Readonly<{ campaign: Campaign; tab: Tab; showCreator: boolean }>) {
  // `readyForReview` is trivially true right after almost any brand/compliance
  // reject (rejecting the campaign never touches ad statuses), so it can't be
  // used to infer "the creator already fixed this" — it just means all ads
  // happen to be approved, which was already true when it got rejected. Show
  // both facts side by side instead of picking one: the reject (with its
  // note) and the readiness signal aren't mutually exclusive.
  const rejected = isRejectedDraft(c.status, c.lastAction);
  return (
    <Link
      to={`/campaigns/${c.id}`}
      className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-line bg-white px-4 py-4 no-underline shadow-[var(--shadow-panel)] transition hover:bg-mist/40 sm:px-5 lg:grid-cols-[minmax(14rem,1.4fr)_minmax(9rem,1fr)_7rem_8rem_minmax(8rem,1fr)_auto]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-teal/15 text-xs font-bold text-teal"
          aria-hidden
        >
          {initials(c.title)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{c.title}</p>
          <p className="mt-0.5 truncate text-xs text-ink-soft">
            Agency · {c.agencyName ?? `Agency #${c.agencyId}`}
          </p>
          {showCreator && (
            <p className="mt-0.5 truncate text-xs text-ink-soft">
              Creator · {c.createdByName ?? c.createdByEmail ?? `User #${c.createdBy}`}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {rejected ? (
              <span className="rounded-md bg-danger px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-white">
                {rejectedByLabel(c.lastStage)}
              </span>
            ) : (
              <StatusBadge status={c.status} />
            )}
            {tab === "draft" &&
              c.aggregate.readyForReview &&
              (!rejected || c.changedSinceRejection) && (
                <span className="rounded-md bg-teal/15 px-2 py-0.5 text-[0.65rem] font-bold text-teal">
                  Ready to submit
                </span>
              )}
          </div>
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Ads
        </p>
        <p className="mt-1 truncate text-sm font-medium text-ink">
          {c.aggregate.progress}
        </p>
      </div>

      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Version
        </p>
        <p className="mt-1 text-sm font-medium text-ink">v{c.currentVersion}</p>
      </div>

      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Updated
        </p>
        <p className="mt-1 text-sm font-medium text-ink">
          {formatWhen(c.updatedAt ?? c.createdAt)}
        </p>
      </div>

      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          {rejected ? "Feedback" : "Notes"}
        </p>
        <p
          className={`mt-1 line-clamp-2 text-sm ${rejected ? "text-danger" : "text-ink-soft"}`}
        >
          {rejected ? c.lastComment || "No note recorded" : c.body || footerLabel(c)}
        </p>
      </div>

      <div className="flex justify-end">
        <span className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink">
          Open
        </span>
      </div>
    </Link>
  );
}

function footerLabel(c: Campaign): string {
  if (c.status === "APPROVED") return "Complete";
  if (c.status === "DRAFT" && c.aggregate.readyForReview) return "Ready to submit";
  if (c.status === "DRAFT" && isMarketingReview(c)) {
    return "Ads clearing marketing";
  }
  if (c.status === "DRAFT") return "In progress";
  if (c.status === "PENDING_COMPLIANCE_REVIEW") return "Compliance review";
  return "Brand review";
}
