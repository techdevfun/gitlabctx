// Facts about the GitLab hidden AI-context block, each with a source.
// Every public claim in this tool traces to one of these entries.
// Checked 2026-12-11. Re-verify before repeating any of them elsewhere.
export const CHECKED_DATE = "2026-12-11";

export const GLAB_PROJECT_ID = 34675721;
export const GLAB_README_URL =
  "https://gitlab.com/api/v4/projects/34675721/repository/files/README.md/raw?ref=HEAD";

export const FACTS = {
  blogUrl:
    "https://blog.dera.page/posts/gitlab-pushes-a-prompt-injection-to-every-instance/",
  blogTitle: "GitLab pushes a prompt injection to every instance",
  blogAuthor: "Mubelotix",
  blogDate: "2026-12-10",
  issueNumber: 601517,
  issueUrl: "https://gitlab.com/gitlab-org/gitlab/-/issues/601517",
  mrEmbed: 240378,
  mrEmbedUrl: "https://gitlab.com/gitlab-org/gitlab/-/merge_requests/240378",
  mrCustomInstructions: 245563,
  mrCustomInstructionsUrl:
    "https://gitlab.com/gitlab-org/gitlab/-/merge_requests/245563",
  mrWordingFix: 280416,
  mrWordingFixUrl:
    "https://gitlab.com/gitlab-org/gitlab/-/merge_requests/280416",
  firstVersion: "19.2",
  firstVersionDate: "2026-07",
  customInstructionsVersion: "19.4",
  customInstructionsDate: "2026-09",
  // Measured by this tool's author on 2026-12-11 by fetching the URL above.
  glabReadmeBytesMeasured: 14109,
  glabReadmeSha256Measured:
    "01624e376eacf17dcab75f8f6bbb0073c64307519a7f72497701bc9fd03b316d",
  // Measured by this tool's author on 2026-12-11 by fetching the URL below.
  recordedPageUrl: "https://gitlab.com/gitlab-org/gitlab/-/work_items/601517",
  recordedPageBytes: 51618,
  recordedPageSha256:
    "f6d8ea47a4f3cde6d9c85391ba0c8919e1dfb54b78262dd455ad7fce37428226",
} as const;
