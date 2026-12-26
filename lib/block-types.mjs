/** Classify a composed page by its purpose, rather than the shell it reuses. */
export const BLOCK_LABELS = {
  screen: "Screens",
  app: "Phone and tablet apps",
  dashboard: "Dashboards",
  collaboration: "Collaboration apps",
  media: "Media apps",
  workspace: "Project workspaces",
  report: "Reports",
  settings: "Settings",
  "landing-page": "Landing pages",
};

export const BLOCK_DESCRIPTIONS = {
  screen: "Whole working pages for internal tools, in one file you can install.",
  app: "Whole native apps in React Native, laid out for a phone, a tablet and a tablet on its side.",
  dashboard: "Metrics, operational overviews and the decisions behind them.",
  collaboration: "Team conversations, meeting rooms and shared notes.",
  media: "Listening, discovery, libraries and playback queues.",
  workspace: "Focused environments for managing a project or matter.",
  report: "Documents that connect readable evidence with useful analysis.",
  settings: "Account preferences, access policies and working save flows.",
  "landing-page": "Complete product stories, from the first impression to the next step.",
};

export const BLOCK_TYPES = Object.keys(BLOCK_LABELS);
