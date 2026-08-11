import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import * as adsApi from "../api/ads";
import * as campaignsApi from "../api/campaigns";
import { Navbar } from "../components/Navbar";
import { PageLoading } from "../components/PageLoading";
import { AdStatusBadge, isRejectedDraft } from "../components/StatusBadge";
import { MEDIA_TYPES, type MediaType } from "../types";

function errMsg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export function AdDetailPage() {
  const { id, adId: adIdParam } = useParams();
  const campaignId = Number(id);
  const adId = Number(adIdParam);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const adQuery = useQuery({
    queryKey: ["ads", adId],
    queryFn: () => adsApi.getAd(adId),
    enabled: Number.isInteger(adId) && adId > 0,
  });

  const campaignQuery = useQuery({
    queryKey: ["campaigns", campaignId],
    queryFn: () => campaignsApi.getCampaign(campaignId),
    enabled: Number.isInteger(campaignId) && campaignId > 0,
  });

  const ad = adQuery.data;
  const campaign = campaignQuery.data;

  const isDraft = ad?.status === "DRAFT";
  const canReopen =
    ad?.status === "APPROVED" && campaign?.status === "DRAFT";

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [mediaType, setMediaType] = useState<MediaType>("image");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    if (!ad) return;
    setTitle(ad.title);
    setBody(ad.body ?? "");
  }, [ad?.id, ad?.title, ad?.body, ad?.currentVersion]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["ads", adId] });
    void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
    void qc.invalidateQueries({ queryKey: ["campaigns"] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      adsApi.updateAd(adId, {
        title: title.trim(),
        body: body.trim() || null,
        expectedVersion: ad!.currentVersion,
      }),
    onSuccess: () => {
      setEditError(null);
      refresh();
    },
    onError: (err) => setEditError(errMsg(err, "Could not save")),
  });

  const submitMutation = useMutation({
    mutationFn: () => adsApi.submitAd(adId, ad!.currentVersion),
    onSuccess: () => {
      setActionError(null);
      refresh();
    },
    onError: (err) => setActionError(errMsg(err, "Could not submit ad")),
  });

  const reopenMutation = useMutation({
    mutationFn: () => adsApi.reopenAd(adId, ad!.currentVersion),
    onSuccess: () => {
      setActionError(null);
      refresh();
    },
    onError: (err) => setActionError(errMsg(err, "Could not reopen ad")),
  });

  const removeMutation = useMutation({
    mutationFn: () => adsApi.removeAd(adId),
    onSuccess: () => {
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ["campaigns", campaignId] });
      void qc.invalidateQueries({ queryKey: ["campaigns"] });
      // The ad no longer exists — nothing left on this page to show.
      navigate(`/campaigns/${campaignId}`, { replace: true });
    },
    onError: (err) => setActionError(errMsg(err, "Could not remove ad")),
  });

  const attachMutation = useMutation({
    mutationFn: () =>
      adsApi.attachMedia(adId, { type: mediaType, url: mediaUrl.trim() }),
    onSuccess: () => {
      setMediaUrl("");
      setMediaError(null);
      refresh();
    },
    onError: (err) => setMediaError(errMsg(err, "Could not attach media")),
  });

  const deleteMutation = useMutation({
    mutationFn: (mediaId: number) => adsApi.deleteMedia(mediaId),
    onSuccess: () => refresh(),
    onError: (err) => setMediaError(errMsg(err, "Could not remove media")),
  });

  if (
    !Number.isInteger(campaignId) ||
    campaignId <= 0 ||
    !Number.isInteger(adId) ||
    adId <= 0
  ) {
    return <ShellError message="Invalid ad id" campaignId={campaignId} />;
  }
  if (adQuery.isPending) return <PageLoading label="Loading ad…" />;
  if (adQuery.isError || !ad) {
    return (
      <ShellError
        message={
          adQuery.error instanceof ApiError ? adQuery.error.message : "Ad not found"
        }
        campaignId={campaignId}
      />
    );
  }
  if (ad.parentId !== campaignId) {
    return (
      <ShellError
        message="This ad does not belong to that campaign"
        campaignId={ad.parentId}
      />
    );
  }

  function onSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    saveMutation.mutate();
  }

  function onAttach(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!mediaUrl.trim()) return;
    attachMutation.mutate();
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_80%_50%_at_0%_0%,rgba(31,111,91,0.08),transparent),var(--color-paper)]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-3xl px-5 pt-8 pb-16">
        <Link
          to={`/campaigns/${campaignId}`}
          className="text-sm font-medium text-ink-soft no-underline hover:text-teal"
        >
          ← {campaign?.title ?? "Campaign"}
        </Link>

        <header className="mt-3 mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl tracking-tight text-ink">{ad.title}</h1>
              <AdStatusBadge status={ad.status} lastAction={ad.lastAction} />
            </div>
            <p className="mt-2 text-sm text-ink-soft">
              Ad · v{ad.currentVersion}
              {campaign ? ` · campaign ${campaign.status}` : null}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {isDraft && (
              <button
                type="button"
                className="btn rounded-full bg-ink px-4 text-white hover:bg-teal"
                disabled={submitMutation.isPending}
                onClick={() => submitMutation.mutate()}
              >
                {submitMutation.isPending ? "Submitting…" : "Submit for marketing"}
              </button>
            )}
            {canReopen && (
              <button
                type="button"
                className="btn btn-ghost rounded-full"
                disabled={reopenMutation.isPending}
                onClick={() => reopenMutation.mutate()}
              >
                {reopenMutation.isPending ? "Reopening…" : "Reopen to edit"}
              </button>
            )}
            {isDraft && (
              <button
                type="button"
                className="btn btn-ghost rounded-full text-danger hover:bg-danger/10"
                disabled={removeMutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(`Remove "${ad.title}" from this campaign? This can't be undone.`)
                  ) {
                    removeMutation.mutate();
                  }
                }}
              >
                {removeMutation.isPending ? "Removing…" : "Remove ad"}
              </button>
            )}
          </div>
        </header>

        {isRejectedDraft(ad.status, ad.lastAction) && ad.lastComment && (
          <section className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-danger">
              Marketing feedback
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink">{ad.lastComment}</p>
          </section>
        )}

        {actionError && (
          <p className="mb-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {actionError}
          </p>
        )}

        <section className="mb-6 rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
          <h2 className="font-display text-xl tracking-tight text-ink">Copy</h2>
          {isDraft ? (
            <form onSubmit={onSave} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-ink-soft">Title</span>
                <input
                  required
                  maxLength={200}
                  className="field-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-ink-soft">Body</span>
                <textarea
                  rows={5}
                  className="field-input resize-y"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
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
            <div className="mt-4 space-y-2 text-sm">
              <p className="font-semibold text-ink">{ad.title}</p>
              {ad.body ? (
                <p className="whitespace-pre-wrap text-ink-soft">{ad.body}</p>
              ) : (
                <p className="text-ink-soft">No body</p>
              )}
              <p className="pt-2 text-xs text-ink-soft">
                Editing is only available in draft
                {canReopen ? " — reopen to make changes." : "."}
              </p>
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-line bg-white/90 p-5 shadow-[var(--shadow-panel)]">
          <h2 className="font-display text-xl tracking-tight text-ink">Media</h2>
          <p className="mt-1 text-xs text-ink-soft">
            Paste image or video URLs. Mutable only while the ad is in draft.
          </p>

          {isDraft && (
            <form onSubmit={onAttach} className="mt-4 grid gap-2 sm:grid-cols-[7rem_1fr_auto]">
              <select
                className="field-input"
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as MediaType)}
                aria-label="Media type"
              >
                {MEDIA_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                required
                type="url"
                className="field-input"
                placeholder="https://…"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
              />
              <button
                type="submit"
                className="btn rounded-xl bg-ink px-4 text-white hover:bg-teal"
                disabled={attachMutation.isPending}
              >
                {attachMutation.isPending ? "Adding…" : "Attach"}
              </button>
            </form>
          )}
          {mediaError && <p className="mt-2 text-sm text-danger">{mediaError}</p>}

          <ul className="mt-4 space-y-2">
            {(ad.media ?? []).length === 0 && (
              <li className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">
                No media attached
              </li>
            )}
            {(ad.media ?? []).map((m) => (
              <li
                key={m.id}
                className="flex items-center gap-3 rounded-2xl bg-mist/60 px-3 py-2.5"
              >
                <span className="rounded-lg bg-white px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-ink-soft">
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
                {isDraft && (
                  <button
                    type="button"
                    className="text-xs font-semibold text-danger hover:underline"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(m.id)}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

function ShellError({
  message,
  campaignId,
}: Readonly<{ message: string; campaignId: number }>) {
  const back =
    Number.isInteger(campaignId) && campaignId > 0
      ? `/campaigns/${campaignId}`
      : "/campaigns";
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar variant="app" />
      <main className="mx-auto max-w-lg px-5 py-16 text-center">
        <p className="text-sm text-danger">{message}</p>
        <Link to={back} className="mt-4 inline-block text-sm font-semibold text-teal">
          Back
        </Link>
      </main>
    </div>
  );
}
