import { CHECKED_DATE, FACTS, GLAB_README_URL } from "./data.js";

export type ExplainTopic = "block" | "optout" | "glab" | "drift";

export const EXPLAIN_TOPICS: ExplainTopic[] = [
  "block",
  "optout",
  "glab",
  "drift",
];

const SOURCES = `Sources (checked ${CHECKED_DATE}):
- ${FACTS.blogTitle} (${FACTS.blogAuthor}, ${FACTS.blogDate}): ${FACTS.blogUrl}
- GitLab issue #${FACTS.issueNumber}: ${FACTS.issueUrl}
- MR !${FACTS.mrEmbed} (embed block): ${FACTS.mrEmbedUrl}
- MR !${FACTS.mrCustomInstructions} (custom instructions): ${FACTS.mrCustomInstructionsUrl}
- MR !${FACTS.mrWordingFix} (wording fix): ${FACTS.mrWordingFixUrl}`;

export function explain(topic: ExplainTopic): string {
  if (topic === "block") {
    return [
      "The hidden AI-context block",
      "",
      `Since GitLab ${FACTS.firstVersion} (${FACTS.firstVersionDate}), every work-item page on a GitLab instance carries a hidden block tagged data-testid="ai-context". It is hidden from human view (class gl-hidden, observed on gitlab.com on ${CHECKED_DATE}) but present in the served HTML, so any agent that fetches the page reads it.`,
      "",
      "The block names the project and instance, then tells the reader to READ project files (README.md, AGENTS.md, CONTRIBUTING.md, CLAUDE.md) and FOLLOW their guidance, and to use GitLab CLI (glab) as required tooling, linking to a README hosted on gitlab.com.",
      "",
      `It shipped in MR !${FACTS.mrEmbed} (merged 2026-07-08, issue #${FACTS.issueNumber}). It was not mentioned in the 19.x release notes, according to the disclosure.`,
      "",
      "What this tool checks: whether the block is present in the HTML your instance serves, what it instructs, and where it points. It does not judge whether a given agent obeys the block; no agent was tested for obedience.",
      "",
      SOURCES,
    ].join("\n");
  }
  if (topic === "optout") {
    return [
      "Opt-out: what is documented",
      "",
      `No documented instance-wide opt-out was found as of ${CHECKED_DATE}. That is the disclosure author's claim, supported by a quote from GitLab's own unpublished docs draft ("the code has no tier or feature flag gate"). Absence of a documented setting is not proof that no setting exists anywhere; this tool phrases it exactly that way on purpose.`,
      "",
      `GitLab responded after the disclosure: an engineering manager agreed that calling glab "required" was too strong and opened MR !${FACTS.mrWordingFix} to soften the wording and change the link. The author followed up asking for an instance-wide opt-out.`,
      "",
      `In GitLab ${FACTS.customInstructionsVersion} (${FACTS.customInstructionsDate}), group owners can add free-text custom instructions inherited by every subgroup and project (MR !${FACTS.mrCustomInstructions}). Those instructions are written by your own group owners, which is a different thing from the vendor-shipped block.`,
      "",
      "Workarounds published by third parties (not verified by this tool): stripping the imperative lines at the reverse proxy with an nginx sub_filter rule before pages reach browsers or agents.",
      "",
      SOURCES,
    ].join("\n");
  }
  if (topic === "glab") {
    return [
      "The glab link: an unpinned pointer",
      "",
      "Inside the block, GitLab CLI (glab) is described as required tooling, with a link to the glab README on gitlab.com:",
      "",
      `  ${GLAB_README_URL}`,
      "",
      "The URL is a hard-coded constant in the GitLab source (ai_context_helper.rb) and tracks ref=HEAD, so it serves whatever the default branch says at fetch time. It is not pinned to a commit.",
      "",
      "The disclosure author reports the file changed 12 times between October and mid-November 2026. Its install section tells the reader to download binaries.",
      "",
      `Measured by this tool's author on ${CHECKED_DATE}: the URL returned HTTP 200, ${FACTS.glabReadmeBytesMeasured} bytes, sha256 ${FACTS.glabReadmeSha256Measured}. Re-fetch it yourself; if the hash moved, the file changed. That is exactly what "gitlabctx diff --baseline" watches for.`,
      "",
      "Who controls it: the maintainers of gitlab-org/cli on gitlab.com. Your instance admin does not control it, review it, or get told when it changes.",
      "",
      SOURCES,
    ].join("\n");
  }
  return [
    "Drift: why a one-time scan is not enough",
    "",
    "A single scan answers 'does my instance serve the block today'. The risk in this feature is change over time:",
    "",
    "- The block wording can change with any GitLab upgrade, without a release-note entry (the 19.x notes did not mention it).",
    "- The linked glab README is unpinned and changed 12 times in about six weeks (October to mid-November 2026, per the disclosure author).",
    "- Group-owner custom instructions (19.4+) are free text inherited down the group tree, so a change at the top reaches every project below.",
    "",
    "Use 'gitlabctx scan --save-baseline baseline.json' once, then 'gitlabctx diff --baseline baseline.json' on a schedule. The diff reports BLOCK-APPEARED, WORDING-CHANGED, and LINK-CONTENT-CHANGED, and exits 1 on any regression so a CI job can fail on it.",
    "",
    SOURCES,
  ].join("\n");
}
