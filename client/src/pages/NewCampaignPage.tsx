import { useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import * as campaignsApi from "../api/campaigns";
import { AgencyCombobox } from "../components/AgencyCombobox";
import { Navbar } from "../components/Navbar";

export function NewCampaignPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [agencyId, setAgencyId] = useState<number | null>(null);
  const [agencyName, setAgencyName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: campaignsApi.createCampaign,
    onSuccess: (campaign) => {
      void qc.invalidateQueries({ queryKey: ["campaigns"] });
      navigate(`/campaigns/${campaign.id}`, { replace: true });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Could not create campaign");
    },
  });

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (agencyId === null) {
      setError("Pick a review agency");
      return;
    }
    setError(null);
    mutation.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      agencyId,
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_80%_50%_at_0%_0%,rgba(31,111,91,0.08),transparent),var(--color-paper)]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-xl px-5 pt-8 pb-16">
        <Link
          to="/campaigns"
          className="text-sm font-medium text-ink-soft no-underline hover:text-teal"
        >
          ← Campaigns
        </Link>
        <h1 className="mt-3 font-display text-3xl tracking-tight text-ink">
          New campaign
        </h1>
        <p className="mt-2 text-sm text-ink-soft">
          Choose the agency that will review this package. Ads you add later inherit
          that agency.
        </p>

        <form
          onSubmit={onSubmit}
          className="mt-8 space-y-4 rounded-3xl border border-line bg-white/90 p-6 shadow-[var(--shadow-panel)]"
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">Name</span>
            <input
              required
              maxLength={200}
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Spring launch"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">
              Description{" "}
              <span className="font-normal opacity-70">(optional)</span>
            </span>
            <textarea
              rows={4}
              maxLength={65_535}
              className="field-input resize-y"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief for reviewers…"
            />
          </label>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">
              Review agency
            </span>
            <AgencyCombobox
              value={agencyId}
              valueName={agencyName}
              placeholder="Search and select an agency"
              onSelect={setAgencyId}
              onSelectName={setAgencyName}
            />
          </div>

          {error && (
            <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
          )}

          <button
            type="submit"
            className="btn w-full rounded-full bg-ink py-2.5 text-white hover:bg-teal"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Creating…" : "Create campaign"}
          </button>
        </form>
      </main>
    </div>
  );
}
