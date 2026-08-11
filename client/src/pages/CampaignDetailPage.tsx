import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import * as adsApi from "../api/ads";
import * as campaignsApi from "../api/campaigns";
import { Navbar } from "../components/Navbar";
import { PageLoading } from "../components/PageLoading";
import { AdStatusBadge, StatusBadge, isRejectedDraft } from "../components/StatusBadge";
import { MEDIA_TYPES, type MediaType } from "../types";
import type { Ad } from "../types/content";

function errMsg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function CampaignDetailPage() {
  const { id } = useParams();
  const campaignId = Number(id);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["campaigns", campaignId],
    queryFn: () => campaignsApi.getCampaign(campaignId),
    enabled: Number.isInteger(campaignId) && campaignId > 0,
  });

  const campaign = query.data;
  const isDraft = campaign?.status === "DRAFT";

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitNote, setSubmitNote] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [adTitle, setAdTitle] = useState("");
  const [adBody, setAdBody] = useState("");
  const [adMediaType, setAdMediaType] = useState<MediaType>("image");
  const [adMediaUrl, setAdMediaUrl] = useState("");
  const [adError, setAdError] = useState<string | null>(null);

  useEffect(() => {
    if (!campaign) return;
    setName(campaign.title);
    setDescription(campaign.body ?? "");
  }, [campaign?.id, campaign?.title, campaign?.body, campaign?.currentVersion]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
    void qc.invalidateQueries({ queryKey: ["campaigns"] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      campaignsApi.updateCampaign(campaignId, {
        name: name.trim(),
        description: description.trim() || null,
        expectedVersion: campaign!.currentVersion,
      }),
    onSuccess: () => {
      setEditError(null);
      refresh();
    },
    onError: (err) => setEditError(errMsg(err, "Could not save")),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      campaignsApi.submitCampaign(campaignId, submitNote.trim(), campaign!.currentVersion),
    onSuccess: () => {
      setSubmitError(null);
      setSubmitOpen(false);
      setSubmitNote("");
      refresh();
    },
    onError: (err) => setSubmitError(errMsg(err, "Could not submit campaign")),
  });

  const addAdMutation = useMutation({
    // Once `createAd` resolves the ad exists server-side, so from here on
    // this can't fail in a way that should look like "adding the ad failed"
    // to the caller — a failed media attach just means it goes out without
    // media attached yet, not that nothing happened. So this always resolves
    // once the ad is created; onError only ever fires for createAd itself.
    mutationFn: async () => {
      const ad = await campaignsApi.createAd(campaignId, {
        title: adTitle.trim(),
        body: adBody.trim() || undefined,
      });
      const url = adMediaUrl.trim();
      if (!url) return ad;

      try {
        await adsApi.attachMedia(ad.id, { type: adMediaType, url });
      } catch {
        // Ignored here — the ad detail page has its own media form/error
        // state, so the creator can just retry attaching there.
      }
      return ad;
    },
    onSuccess: (ad) => {
      setAdTitle("");
      setAdBody("");
      setAdMediaUrl("");
      setAdMediaType("image");
      setAdError(null);
      refresh();
      navigate(`/campaigns/${campaignId}/ads/${ad.id}`);
    },
    onError: (err) => setAdError(errMsg(err, "Could not add ad")),
  });

  if (!Number.isInteger(campaignId) || campaignId <= 0) {
    return <NotFound message="Invalid campaign id" />;
  }
  if (query.isPending) return <PageLoading label="Loading campaign…" />;
  if (query.isError || !campaign) {
    return (
      <NotFound
        message={
          query.error instanceof ApiError ? query.error.message : "Campaign not found"
        }
      />
    );
  }

  function onSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    saveMutation.mutate();
  }

  function onAddAd(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!adTitle.trim()) return;
    addAdMutation.mutate();
  }

  function onSubmitCampaign(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!submitNote.trim()) {
      setSubmitError("A note describing what you built or changed is required");
      return;
    }
    setSubmitError(null);
    submitMutation.mutate();
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_80%_50%_at_0%_0%,rgba(31,111,91,0.08),transparent),var(--color-paper)]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl px-5 pt-8 pb-16">
        <Link
          to="/campaigns"
          className="text-sm font-medium text-ink-soft no-underline hover:text-teal"
        >
          ← Campaigns
        </Link>

        <header className="mt-3 mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl tracking-tight text-ink">
                {campaign.title}
              </h1>
              <StatusBadge status={campaign.status} />
            </div>
            <p className="mt-2 text-sm text-ink-soft">
              {campaign.aggregate.progress}
              {campaign.aggregate.readyForReview && campaign.status === "DRAFT"
                ? " · ready for brand review"
                : null}
              {" · "}
              {campaign.agencyName ?? `Agency #${campaign.agencyId}`}
              {" · "}v{campaign.currentVersion}
            </p>
          </div>

          {isDraft && !submitOpen && (
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <button
                type="button"
                className="btn rounded-full bg-ink px-5 text-white hover:bg-teal disabled:opacity-50"
                disabled={!campaign.aggregate.readyForReview}
                title={
                  campaign.aggregate.readyForReview
                    ? "Submit for brand review"
                    : "All ads must be approved first"
                }
                onClick={() => {
                  setSubmitOpen(true);
                  setSubmitError(null);
                }}
              >
                Submit campaign
              </button>
              {!campaign.aggregate.readyForReview && (
                <p className="max-w-xs text-xs text-ink-soft sm:text-right">
                  Submit unlocks when every ad is approved by marketing.
                </p>
              )}
              {submitError && (
                <p className="max-w-sm text-xs text-danger sm:text-right">{submitError}</p>
              )}
            </div>
          )}

          {isDraft && submitOpen && (
            <form
              onSubmit={onSubmitCampaign}
              className="w-full space-y-2 rounded-2xl border border-line bg-white p-3.5 text-left shadow-[var(--shadow-panel)] sm:w-80"
            >
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-ink-soft">
                  What did you build or change? (required)
                </span>
                <textarea
                  rows={3}
                  required
                  className="field-input resize-y"
                  placeholder="e.g. Fixed hero copy, swapped video ad #2, added the missing CTA"
                  value={submitNote}
                  onChange={(e) => setSubmitNote(e.target.value)}
                  autoFocus
                />
              </label>
              {submitError && <p className="text-sm text-danger">{submitError}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="btn rounded-full bg-ink px-4 text-white hover:bg-teal"
                  disabled={submitMutation.isPending}
                >
                  {submitMutation.isPending ? "Submitting…" : "Confirm submit"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost rounded-full"
                  disabled={submitMutation.isPending}
                  onClick={() => {
                    setSubmitOpen(false);
                    setSubmitNote("");
                    setSubmitError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </header>

        {isRejectedDraft(campaign.status, campaign.lastAction) && campaign.lastComment && (
          <section className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-danger">
              {campaign.lastStage === "compliance"
                ? "Compliance feedback"
                : campaign.lastStage === "brand"
                  ? "Brand feedback"
                  : "Reviewer feedback"}
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink">
              {campaign.lastComment}
            </p>
          </section>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(280px,380px)_1fr]">
          <section className="rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
            <h2 className="font-display text-xl tracking-tight text-ink">Details</h2>
            {isDraft ? (
              <form onSubmit={onSave} className="mt-4 space-y-3">
                <p className="rounded-xl bg-mist/70 px-3 py-2 text-xs text-ink-soft">
                  Review agency ·{" "}
                  <span className="font-semibold text-ink">
                    {campaign.agencyName ?? `Agency #${campaign.agencyId}`}
                  </span>
                </p>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-soft">
                    Name
                  </span>
                  <input
                    required
                    maxLength={200}
                    className="field-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-soft">
                    Description
                  </span>
                  <textarea
                    rows={5}
                    className="field-input resize-y"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
                {editError && <p className="text-sm text-danger">{editError}</p>}
                <button
                  type="submit"
                  className="btn rounded-full bg-ink px-4 text-white hover:bg-teal"
                  disabled={saveMutation.isPending}
                >
                  {saveMutation.isPending ? "Saving…" : "Save changes"}
                </button>
              </form>
            ) : (
              <div className="mt-4 space-y-3 text-sm">
                <p className="text-ink-soft">
                  Locked while the campaign is in review. Status:{" "}
                  <strong className="text-ink">{campaign.status}</strong>
                </p>
                {campaign.body && (
                  <p className="whitespace-pre-wrap text-ink">{campaign.body}</p>
                )}
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-3xl border border-line bg-white/90 shadow-[var(--shadow-panel)]">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl tracking-tight text-ink">Ads</h2>
                <span className="text-xs text-ink-soft">
                  {campaign.ads.length} in package
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-soft">
                Each ad goes through marketing QC before the campaign can be submitted.
              </p>
            </div>

            {isDraft && (
              <form
                onSubmit={onAddAd}
                className="space-y-3 border-b border-line bg-mist/35 px-5 py-4"
              >
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Add ad
                </h3>
                <input
                  required
                  maxLength={200}
                  className="field-input"
                  placeholder="Ad title"
                  value={adTitle}
                  onChange={(e) => setAdTitle(e.target.value)}
                />
                <textarea
                  rows={2}
                  className="field-input resize-y"
                  placeholder="Copy / body (optional)"
                  value={adBody}
                  onChange={(e) => setAdBody(e.target.value)}
                />
                <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
                  <select
                    className="field-input"
                    value={adMediaType}
                    onChange={(e) => setAdMediaType(e.target.value as MediaType)}
                    aria-label="Media type"
                  >
                    {MEDIA_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    className="field-input"
                    placeholder="Paste media URL (optional) — https://…"
                    value={adMediaUrl}
                    onChange={(e) => setAdMediaUrl(e.target.value)}
                  />
                </div>
                {adError && <p className="text-sm text-danger">{adError}</p>}
                <button
                  type="submit"
                  className="btn rounded-full bg-ink px-4 text-white hover:bg-teal"
                  disabled={addAdMutation.isPending}
                >
                  {addAdMutation.isPending ? "Adding…" : "Add ad"}
                </button>
              </form>
            )}

            <AdList
              campaignId={campaignId}
              ads={campaign.ads}
              canAddAds={isDraft}
              campaignIsDraft={isDraft}
            />
          </section>
        </div>
      </main>
    </div>
  );
}

function AdList({
  campaignId,
  ads,
  canAddAds,
  campaignIsDraft,
}: Readonly<{
  campaignId: number;
  ads: Ad[];
  canAddAds: boolean;
  campaignIsDraft: boolean;
}>) {
  if (ads.length === 0) {
    return (
      <div className="p-2 sm:p-3">
        <p className="m-3 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">
          No ads yet
          {canAddAds ? " — add one above to start the package." : "."}
        </p>
      </div>
    );
  }

  return (
    <div className="p-2 sm:p-3">
      <ul className="divide-y divide-line/70">
        {ads.map((ad) => (
          <AdRow
            key={ad.id}
            campaignId={campaignId}
            ad={ad}
            campaignIsDraft={campaignIsDraft}
          />
        ))}
      </ul>
    </div>
  );
}

function AdRow({
  campaignId,
  ad,
  campaignIsDraft,
}: Readonly<{
  campaignId: number;
  ad: Ad;
  campaignIsDraft: boolean;
}>) {
  const qc = useQueryClient();
  const rejected = isRejectedDraft(ad.status, ad.lastAction);
  // Same rule the server enforces (`beforeReopen` in ads.service): an
  // approved ad can only be reopened while its parent campaign is still
  // DRAFT — once submitted, the package is frozen for review.
  const canReopen = campaignIsDraft && ad.status === "APPROVED";
  // Same rule as editing (`isEditable`): an ad can only be removed while
  // it's DRAFT, which — since reopen itself is gated on the campaign being
  // DRAFT — already guarantees the campaign is too.
  const canRemove = campaignIsDraft && ad.status === "DRAFT";

  const reopenMutation = useMutation({
    mutationFn: () => adsApi.reopenAd(ad.id, ad.currentVersion),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
      void qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: () => adsApi.removeAd(ad.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
      void qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });

  return (
    <li>
      <Link
        to={`/campaigns/${campaignId}/ads/${ad.id}`}
        className="flex items-center justify-between gap-3 rounded-2xl px-3 py-3 no-underline transition hover:bg-mist/50"
      >
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{ad.title}</p>
          {rejected && ad.lastComment ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-danger">
              Marketing: {ad.lastComment}
            </p>
          ) : (
            ad.body && (
              <p className="mt-0.5 line-clamp-1 text-xs text-ink-soft">{ad.body}</p>
            )
          )}
          {reopenMutation.isError && (
            <p className="mt-0.5 text-xs text-danger">
              {errMsg(reopenMutation.error, "Could not reopen ad")}
            </p>
          )}
          {removeMutation.isError && (
            <p className="mt-0.5 text-xs text-danger">
              {errMsg(removeMutation.error, "Could not remove ad")}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canReopen && (
            <button
              type="button"
              className="btn btn-ghost rounded-full px-3 py-1 text-xs"
              disabled={reopenMutation.isPending}
              onClick={(e) => {
                // The row itself is a Link — stop the click from also
                // navigating to the ad detail page.
                e.preventDefault();
                e.stopPropagation();
                reopenMutation.mutate();
              }}
            >
              {reopenMutation.isPending ? "Reopening…" : "Reopen to edit"}
            </button>
          )}
          {canRemove && (
            <button
              type="button"
              className="btn btn-ghost rounded-full px-3 py-1 text-xs text-danger hover:bg-danger/10"
              disabled={removeMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (window.confirm(`Remove "${ad.title}" from this campaign? This can't be undone.`)) {
                  removeMutation.mutate();
                }
              }}
            >
              {removeMutation.isPending ? "Removing…" : "Remove"}
            </button>
          )}
          <AdStatusBadge status={ad.status} lastAction={ad.lastAction} />
        </div>
      </Link>
    </li>
  );
}

function NotFound({ message }: Readonly<{ message: string }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar variant="app" />
      <main className="mx-auto max-w-lg px-5 py-16 text-center">
        <p className="text-sm text-danger">{message}</p>
        <Link to="/campaigns" className="mt-4 inline-block text-sm font-semibold text-teal">
          Back to campaigns
        </Link>
      </main>
    </div>
  );
}
