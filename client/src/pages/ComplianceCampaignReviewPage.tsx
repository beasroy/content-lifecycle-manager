import { useState, type SubmitEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import * as campaignsApi from "../api/campaigns";
import { Navbar } from "../components/Navbar";
import { PageLoading } from "../components/PageLoading";
import { AdStatusBadge, StatusBadge } from "../components/StatusBadge";
import type { AdDetail } from "../types/content";

function errMsg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function ComplianceCampaignReviewPage() {
  const { id: idParam } = useParams();
  const campaignId = Number(idParam);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"idle" | "approve" | "reject">("idle");
  const [error, setError] = useState<string | null>(null);

  const campaignQuery = useQuery({
    queryKey: ["campaigns", campaignId],
    queryFn: () => campaignsApi.getCampaign(campaignId),
    enabled: Number.isInteger(campaignId) && campaignId > 0,
  });

  const campaign = campaignQuery.data;

  const decideMutation = useMutation({
    mutationFn: async (action: "approve" | "reject") => {
      const expectedVersion = campaign!.currentVersion;
      if (action === "approve") {
        return campaignsApi.approveCampaign(campaignId, {
          expectedVersion,
          comment: note.trim() || undefined,
        });
      }
      return campaignsApi.rejectCampaign(campaignId, {
        expectedVersion,
        comment: note.trim(),
      });
    },
    onSuccess: () => {
      setError(null);
      void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
      void qc.invalidateQueries({ queryKey: ["campaigns"] });
      navigate("/review/compliance", { replace: true });
    },
    onError: (err) => setError(errMsg(err, "Decision failed")),
  });

  if (!Number.isInteger(campaignId) || campaignId <= 0) {
    return <ShellError message="Invalid campaign id" />;
  }
  if (campaignQuery.isPending) return <PageLoading label="Loading campaign…" />;
  if (campaignQuery.isError || !campaign) {
    return (
      <ShellError
        message={
          campaignQuery.error instanceof ApiError
            ? campaignQuery.error.message
            : "Campaign not found"
        }
      />
    );
  }

  const canDecide = campaign.status === "PENDING_COMPLIANCE_REVIEW";
  const showCreatorNote =
    campaign.lastAction === "submit" && Boolean(campaign.lastComment);

  function onConfirm(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (mode === "reject" && !note.trim()) {
      setError("A note is required when rejecting");
      return;
    }
    if (mode === "idle") return;
    setError(null);
    decideMutation.mutate(mode);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_80%_50%_at_0%_0%,rgba(196,92,38,0.08),transparent),var(--color-paper)]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-5xl px-5 pt-8 pb-16 sm:px-8">
        <Link
          to="/review/compliance"
          className="text-sm font-medium text-ink-soft no-underline hover:text-accent"
        >
          ← Compliance queue
        </Link>

        <header className="mt-3 mb-8">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl tracking-tight text-ink">
              {campaign.title}
            </h1>
            <StatusBadge status={campaign.status} />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {campaign.agencyName ? <>{campaign.agencyName} · </> : null}
            v{campaign.currentVersion} · {campaign.aggregate.progress} ads approved
          </p>
        </header>

        {!canDecide && (
          <p className="mb-6 rounded-xl border border-line bg-mist/60 px-4 py-3 text-sm text-ink-soft">
            This campaign is not awaiting your review
            {campaign.status === "APPROVED"
              ? " — it has already cleared final sign-off."
              : campaign.status === "DRAFT"
                ? " — it is back in draft with the creator."
                : "."}
          </p>
        )}

        {showCreatorNote && (
          <section className="mb-6 rounded-3xl border border-accent/30 bg-accent/5 p-5 shadow-[var(--shadow-panel)]">
            <h2 className="font-display text-lg tracking-tight text-ink">
              Creator's note
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
              {campaign.lastComment}
            </p>
          </section>
        )}

        <section className="mb-6 rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
          <h2 className="font-display text-xl tracking-tight text-ink">Campaign</h2>
          <p className="mt-3 font-semibold text-ink">{campaign.title}</p>
          {campaign.body ? (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
              {campaign.body}
            </p>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">No description</p>
          )}
        </section>

        <section className="mb-6">
          <h2 className="mb-3 font-display text-xl tracking-tight text-ink">
            Ads ({campaign.ads.length})
          </h2>
          {campaign.ads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center text-sm text-ink-soft">
              No ads in this campaign
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {campaign.ads.map((ad) => (
                <li key={ad.id}>
                  <AdCard ad={ad} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {canDecide && (
          <section className="rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
            <h2 className="font-display text-xl tracking-tight text-ink">Decision</h2>
            <p className="mt-1 text-xs text-ink-soft">
              Notes are optional on approve, required on reject. Approving here is the
              final sign-off — the campaign locks as Approved.
            </p>

            {mode === "idle" ? (
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn rounded-full bg-teal px-5 text-white hover:bg-ink"
                  onClick={() => {
                    setMode("approve");
                    setNote("");
                    setError(null);
                  }}
                >
                  Approve &amp; lock
                </button>
                <button
                  type="button"
                  className="btn rounded-full border border-danger/30 bg-danger/10 px-5 text-danger hover:bg-danger/15"
                  onClick={() => {
                    setMode("reject");
                    setNote("");
                    setError(null);
                  }}
                >
                  Reject
                </button>
              </div>
            ) : (
              <form onSubmit={onConfirm} className="mt-5 space-y-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-soft">
                    {mode === "reject" ? "Rejection note (required)" : "Note (optional)"}
                  </span>
                  <textarea
                    rows={4}
                    className="field-input resize-y"
                    placeholder={
                      mode === "reject"
                        ? "What should the creator fix?"
                        : "Optional feedback for the audit trail…"
                    }
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    required={mode === "reject"}
                    autoFocus
                  />
                </label>

                {error && (
                  <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className={`btn rounded-full px-5 text-white ${
                      mode === "approve"
                        ? "bg-teal hover:bg-ink"
                        : "bg-danger hover:bg-danger/90"
                    }`}
                    disabled={decideMutation.isPending}
                  >
                    {decideMutation.isPending
                      ? "Submitting…"
                      : mode === "approve"
                        ? "Confirm approve"
                        : "Confirm reject"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost rounded-full"
                    disabled={decideMutation.isPending}
                    onClick={() => {
                      setMode("idle");
                      setNote("");
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function AdCard({ ad }: Readonly<{ ad: AdDetail }>) {
  return (
    <div className="rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-display text-lg tracking-tight text-ink">{ad.title}</h3>
        <AdStatusBadge status={ad.status} lastAction={ad.lastAction} />
      </div>
      {ad.body ? (
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
          {ad.body}
        </p>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">No body copy</p>
      )}

      <ul className="mt-4 space-y-2">
        {(ad.media ?? []).length === 0 && (
          <li className="rounded-2xl border border-dashed border-line px-4 py-4 text-center text-sm text-ink-soft">
            No media attached
          </li>
        )}
        {(ad.media ?? []).map((m) => (
          <li
            key={m.id}
            className="flex flex-col gap-2 rounded-2xl bg-mist/60 px-3 py-3 sm:flex-row sm:items-center"
          >
            <span className="w-fit rounded-lg bg-white px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-ink-soft">
              {m.mediaType}
            </span>
            <a
              href={m.url}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 flex-1 truncate text-sm font-medium"
            >
              {m.url}
            </a>
            {m.mediaType === "image" && (
              <img
                src={m.url}
                alt=""
                className="max-h-28 rounded-lg border border-line object-cover sm:max-w-[10rem]"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShellError({ message }: Readonly<{ message: string }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar variant="app" />
      <main className="mx-auto max-w-lg px-5 py-16 text-center">
        <p className="text-sm text-danger">{message}</p>
        <Link
          to="/review/compliance"
          className="mt-4 inline-block text-sm font-semibold text-accent"
        >
          Back to queue
        </Link>
      </main>
    </div>
  );
}
