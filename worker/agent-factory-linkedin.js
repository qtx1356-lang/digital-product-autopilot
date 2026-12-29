const LINKEDIN_MAX_COMMENTARY = 3000;

export function normalizeLinkedInMemberIdentity(profile = {}) {
  const subject = String(profile.sub || "").trim();
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(subject)) {
    throw new Error("LinkedIn did not return a valid member identity. Reconnect with OpenID Connect profile access.");
  }
  const name = String(profile.name || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0,120);
  return { authorUrn: "urn:li:person:" + subject, accountLabel: name || "LinkedIn member" };
}

export function buildLinkedInTextPost({ authorUrn, commentary } = {}) {
  const author = String(authorUrn || "").trim();
  if (!/^urn:li:person:[A-Za-z0-9_-]{1,256}$/.test(author)) {
    throw new Error("Only a connected LinkedIn member profile can publish from this workflow.");
  }
  const text = String(commentary || "").trim();
  if (!text || text.length > LINKEDIN_MAX_COMMENTARY) {
    throw new Error("LinkedIn post text must contain 1–3,000 characters.");
  }
  return {
    author,
    commentary: text,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: []
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false
  };
}

export function normalizeLinkedInPostResponse({ status, postUrn } = {}) {
  if (Number(status) !== 201) throw new Error("LinkedIn did not confirm that the post was created.");
  const urn = String(postUrn || "").trim();
  if (!/^urn:li:(?:share|ugcPost):[A-Za-z0-9_-]{1,160}$/.test(urn)) {
    throw new Error("LinkedIn returned an unexpected post identifier. Check the profile before retrying.");
  }
  return {
    postUrn: urn,
    publishedUrl: "https://www.linkedin.com/feed/update/" + urn
  };
}

export function canReconcileLinkedInPublication({ status, channel, publicationStatus, publicationLockToken } = {}) {
  return status === "approved" &&
    channel === "LinkedIn post" &&
    publicationStatus === "not_posted" &&
    Boolean(String(publicationLockToken || "").trim());
}
