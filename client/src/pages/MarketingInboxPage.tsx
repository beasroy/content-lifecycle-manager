import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import * as adsApi from "../api/ads";
import { Navbar } from "../components/Navbar";
import { PageLoading } from "../components/PageLoading";
import { StatusBadge, isRejectedDraft } from "../components/StatusBadge";
import type { AdQueueItem } from "../types/content";

type Tab = "pending" | "approved" | "rejected";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

function initials(title: string) {
  return title
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "AD";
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

export function MarketingInboxPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("pending");

  const queueQuery = useQuery({
    queryKey: ["ads", "queue"],
    queryFn: () => adsApi.listReviewQueue(),
  });

  const buckets = useMemo(() => {
    const items = queueQuery.data ?? [];
    const byId = (a: AdQueueItem, b: AdQueueItem) => a.id - b.id;
    return {
      pending: items.filter((i) => i.status === "PENDING_MARKETING_REVIEW").sort(byId),
      approved: items.filter((i) => i.status === "APPROVED").sort(byId),
      rejected: items.filter((i) => isRejectedDraft(i.status, i.lastAction)).sort(byId),
    };
  }, [queueQuery.data]);

  const visible = buckets[tab];

  if (queueQuery.isPending) return <PageLoading label="Loading review queue…" />;

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-7xl px-5 pt-6 pb-16 sm:px-8">
        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
            Marketing
          </p>
          <h1 className="mt-1 font-display text-3xl tracking-tight text-ink">Ad review</h1>
        </header>

        {/* Tab strip — count badges, no search */}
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
                      ? t.id === "rejected"
                        ? "bg-danger/15 text-danger"
                        : t.id === "approved"
                          ? "bg-teal/15 text-teal"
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

        {queueQuery.isError && (
          <p className="mb-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {queueQuery.error instanceof ApiError
              ? queueQuery.error.message
              : "Failed to load queue items"}
          </p>
        )}

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
            <p className="font-display text-xl text-ink">
              {tab === "pending" && "Nothing pending"}
              {tab === "approved" && "No approved ads yet"}
              {tab === "rejected" && "No rejected ads"}
            </p>
            <p className="mt-2 text-sm text-ink-soft">
              {tab === "pending" &&
                "No ads awaiting marketing review for your agency right now."}
              {tab === "approved" &&
                "Ads you approve will show up here while they stay approved."}
              {tab === "rejected" &&
                "Rejects return ads to draft — they appear here until the creator resubmits."}
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((item) => (
              <li key={item.id}>
                <AdRow item={item} tab={tab} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function AdRow({ item, tab }: Readonly<{ item: AdQueueItem; tab: Tab }>) {
  return (
    <Link
      to={`/review/marketing/ads/${item.id}`}
      className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-line bg-white px-4 py-4 no-underline shadow-[var(--shadow-panel)] transition hover:bg-mist/40 sm:px-5 lg:grid-cols-[minmax(14rem,1.4fr)_minmax(9rem,1fr)_7rem_8rem_minmax(8rem,1fr)_auto]"
    >
      {/* Identity */}
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent-deep"
          aria-hidden
        >
          {initials(item.title)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{item.title}</p>
          <p className="mt-0.5 truncate text-xs text-ink-soft">{item.campaignTitle}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {tab === "rejected" ? (
              <span className="rounded-md bg-danger px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-white">
                Rejected
              </span>
            ) : (
              <StatusBadge status={item.status} />
            )}
            {item.agencyName && (
              <span className="rounded-md border border-line px-2 py-0.5 text-[0.65rem] font-semibold text-ink-soft">
                {item.agencyName}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Campaign */}
      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Campaign
        </p>
        <p className="mt-1 truncate text-sm font-medium text-ink">{item.campaignTitle}</p>
      </div>

      {/* Version */}
      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Version
        </p>
        <p className="mt-1 text-sm font-medium text-ink">v{item.currentVersion}</p>
      </div>

      {/* Updated */}
      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          Updated
        </p>
        <p className="mt-1 text-sm font-medium text-ink">
          {formatWhen(item.updatedAt ?? item.createdAt)}
        </p>
      </div>

      {/* Note / body preview */}
      <div className="min-w-0">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          {tab === "rejected" ? "Reject note" : "Copy"}
        </p>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">
          {tab === "rejected"
            ? item.lastComment || "No note recorded"
            : item.body || "No body"}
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
