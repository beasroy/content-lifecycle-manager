import { createHash } from "node:crypto";
import type { MediaType } from "../db/constants";

export interface FingerprintMedia {
  mediaType: MediaType;
  url: string;
  storageKey: string | null;
  position: number;
}

/** An ad as it contributes to its campaign's fingerprint. */
export interface FingerprintAd {
  id: number;
  currentVersion: number;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Fingerprint of an **ad's** reviewable payload: title, body, and the media set
 * in a stable order (SPEC.md §3.4).
 *
 * Stored as `content_versions.payload_hash` on each submit, which makes the
 * no-op-resubmit guard a single hash comparison instead of re-reading and
 * re-normalizing the previous version's media.
 *
 * Media contributes its *relative order*, not its absolute `position` values:
 * `position` is the sort key (ties broken by url, so the ordering is total) but
 * is not itself hashed. Swapping two items therefore changes the hash and counts
 * as a real change; renumbering positions 0,1 -> 0,10 without altering the order
 * does not. That's deliberate — if the set renders identically, a reviewer is
 * looking at the same payload.
 */
export function fingerprintAd(
  title: string,
  body: string | null,
  mediaRows: readonly FingerprintMedia[]
): string {
  const media = [...mediaRows]
    .sort((a, b) => a.position - b.position || a.url.localeCompare(b.url))
    .map((m) => `${m.mediaType}|${m.url}|${m.storageKey ?? ""}`)
    .join(";");

  return sha256(`${title}|${body ?? ""}|${media}`);
}

/**
 * Fingerprint of a **campaign's** reviewable payload: its own title and body,
 * plus the identity and version of every ad in the package.
 *
 * Including the ad set is load-bearing, not decoration. A campaign is rejected
 * because of one of its ads; the creator reopens that ad, fixes it, and gets it
 * re-approved; then resubmits the campaign. The campaign's own title and body
 * never changed — so without the ad set in the hash, the no-op guard would
 * wrongly refuse that resubmit with 422 and the package could never move
 * forward. `currentVersion` bumps on every ad transition, so any ad that went
 * through a fix/re-review cycle changes this hash.
 */
export function fingerprintCampaign(
  title: string,
  body: string | null,
  ads: readonly FingerprintAd[]
): string {
  const adSet = [...ads]
    .sort((a, b) => a.id - b.id)
    .map((ad) => `${ad.id}@${ad.currentVersion}`)
    .join(";");

  return sha256(`${title}|${body ?? ""}|${adSet}`);
}
