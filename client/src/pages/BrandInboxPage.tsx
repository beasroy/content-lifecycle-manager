import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import * as campaignsApi from "../api/campaigns";
import { Navbar } from "../components/Navbar";
import { PageLoading } from "../components/PageLoading";
import { StatusBadge, isRejectedDraft, rejectedByLabel } from "../components/StatusBadge";
import type { Campaign } from "../types/content";

type Tab = "pending" | "cleared" | "rejected";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "pending", label: "Pending" },
  { id: "cleared", label: "Cleared" },
  { id: "rejected", label: "Rejected" },
];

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

function initials(title: string) {
  return (
    title
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "CM"
  );
}

export function BrandInboxPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("pending");

  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: () => campaignsApi.listCampaigns(),
  });

  const buckets = useMemo(() => {
    const items = campaignsQuery.data ?? [];
    const byId = (a: Campaign, b: Campaign) => a.id - b.id;
    return {
      pending: items.filter((c) => c.status === "PENDING_BRAND_REVIEW").sort(byId),
      cleared: items
        .filter(
          (c) => c.status === "PENDING_COMPLIANCE_REVIEW" || c.status === "APPROVED"
        )
        .sort(byId),
      rejected: items
        .filter((c) => isRejectedDraft(c.status, c.lastAction))
        .sort(byId),
    };
  }, [campaignsQuery.data]);

  const visible = buckets[tab];

  if (campaignsQuery.isPending) return <PageLoading label="Loading review queue…" />;

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-7xl px-5 pt-6 pb-16 sm:px-8">
        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
            Brand
          </p>
          <h1 className="mt-1 font-display text-3xl tracking-tight text-ink">
            Campaign review
          </h1>
        </header>

        <div
          role="tablist"
          aria-label="Review status"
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
                    active
                      ? t.id === "cleared"
                        ? "bg-teal/15 text-teal"
                        : t.id === "rejected"
                          ? "bg-danger/15 text-danger"
                          : "bg-amber-400/90 text-amber-950"
                      : "bg-mist text-ink-soft"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {user?.agencyId == null && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Your account has no agency assigned — an admin must set one before you can
            review.
          </p>
        )}

        {campaignsQuery.isError && (
          <p className="mb-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {campaignsQuery.error instanceof ApiError
              ? campaignsQuery.error.message
              : "Failed to load queue items"}
          </p>
        )}

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
            <p className="font-display text-xl text-ink">
              {tab === "pending" && "Nothing pending"}
              {tab === "cleared" && "No cleared campaigns yet"}
              {tab === "rejected" && "No rejected campaigns"}
            </p>
            <p className="mt-2 text-sm text-ink-soft">
              {tab === "pending" &&
                "No campaigns awaiting brand review for your agency right now."}
              {tab === "cleared" &&
                "Campaigns you approve stay here through compliance review and beyond."}
              {tab === "rejected" &&
                "Campaigns sent back to draft appear here until the creator resubmits."}
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((c) => (
              <li key={c.id}>
                <CampaignRow campaign={c} tab={tab} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function CampaignRow({
  campaign,
  tab,
}: Readonly<{ campaign: Campaign; tab: Tab }>) {
  return (
    <Link
      to={`/review/brand/campaigns/${campaign.id}`}
      className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-line bg-white px-4 py-4 no-underline shadow-[var(--shadow-panel)] transition hover:bg-mist/40 sm:px-5 lg:grid-cols-[minmax(14rem,1.4fr)_minmax(9rem,1fr)_7rem_8rem_minmax(8rem,1fr)_auto]"
    >
      {/* Identity */}
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent-deep"
          aria-hidden
        >
          {initials(campaign.title)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{campaign.title}</p>
          {tab === "rejected" && campaign.lastComment ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-danger">
              {campaign.lastComment}
            </p>
          ) : (
            <p className="mt-0.5 truncate text-xs text-ink-soft">
              {campaign.agencyName ?? "—"}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {tab === "rejected" ? (
              <span className="rounded-md bg-danger px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-white">
                {rejectedByLabel(campaign.lastStage)}
              </span>
            ) : (
              <StatusBadge status={campaign.status} />
            )}
            {campaign.agencyName && (
              <span className="rounded-md border border-line px-2 py-0.5 text-[0.65rem] font-semibold text-ink-soft">
                {campaign.agencyName}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Agency */}
      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Agency
        </p>
        <p className="mt-1 truncate text-sm font-medium text-ink">
          {campaign.agencyName ?? "—"}
        </p>
      </div>

      {/* Version */}
      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Version
        </p>
        <p className="mt-1 text-sm font-medium text-ink">v{campaign.currentVersion}</p>
      </div>

      {/* Updated */}
      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Updated
        </p>
        <p className="mt-1 text-sm font-medium text-ink">
          {formatWhen(campaign.updatedAt ?? campaign.createdAt)}
        </p>
      </div>

      {/* Ad progress */}
      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Ads
        </p>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">
          {campaign.aggregate.progress}
        </p>
      </div>

      {/* Action */}
      <div className="flex justify-end">
        <span className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink">
          {tab === "pending" ? "Review" : "Open"}
        </span>
      </div>
    </Link>
  );
}
