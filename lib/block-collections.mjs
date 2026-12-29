/** The order screens are shown in. One that isn't listed goes last. */
export const SCREEN_ORDER = [
  "screen-agent-operations", "screen-shared-inbox", "screen-analytics", "screen-calendar", "screen-team-chat",
  "screen-accounts", "screen-project-tracker", "screen-knowledge-base", "screen-hiring", "screen-invoicing",
  "screen-approvals", "screen-clinic-desk", "screen-dispatch", "screen-retention", "screen-admin-console", "screen-back-office",
  "screen-game-launcher", "screen-game-companion", "screen-live-ops", "screen-tournament-desk", "screen-player-support",
];

/** The same for the native apps. */
export const APP_ORDER = [
  "mobile-app-mail", "mobile-app-banking", "mobile-app-home", "mobile-app-training", "mobile-app-till", "mobile-app-ward",
  "mobile-app-notebook", "mobile-app-inspection", "mobile-app-driver", "mobile-app-community", "mobile-app-sign-in",
  "mobile-app-puzzle", "mobile-app-card-battler", "mobile-app-game-companion",
];

/** The Blocks page beyond whole screens: working flows, by the job a company needs done. Slugs are catalogue entries. */
export const BLOCK_COLLECTIONS = [
  {
    id: "landing",
    title: "Landing pages",
    description: "Whole pages, from the navigation to the footer, each built around one thing visitors can do.",
    slugs: ["landing-glass-ai", "landing-glass-commerce", "landing-developer-tool", "landing-mobile-app", "landing-game-launch", "landing-esports-event", "block-saas-landing"],
  },
  {
    id: "buying",
    title: "Buying and billing",
    description: "From choosing a plan to leaving one, with every price worked out in front of the buyer.",
    slugs: ["billing-purchase-flow", "billing-cancel-flow", "billing-plan-change", "billing-seat-manager", "billing-usage-forecast", "checkout-fold", "billing-overview", "billing-invoice-list", "billing-payment-methods"],
  },
  {
    id: "access",
    title: "Sign-in and access",
    description: "One-time codes, two-factor, single sign-on, and who is allowed to do what.",
    slugs: ["auth-otp", "auth-two-factor-setup", "auth-sso-setup", "auth-sign-in", "auth-passkey", "auth-recovery-codes", "app-permission-matrix", "saas-access-requests", "saas-audit-trail"],
  },
  {
    id: "data",
    title: "Getting data in and out",
    description: "Imports that catch mistakes before they land, and tables that survive a real Monday.",
    slugs: ["data-import-wizard", "commerce-catalog-import", "data-query-builder", "data-bulk-action-review", "data-column-workbench", "data-grid-fill", "data-pivot-configurator", "saas-saved-views", "saas-report-scheduler"],
  },
  {
    id: "customers",
    title: "Knowing your customers",
    description: "Who stays, who is drifting, and what to do about it today.",
    slugs: ["chart-cohort-retention", "saas-customer-health", "saas-support-triage", "commerce-customer-timeline", "dashboard-kpi-cards", "forms-branching-survey"],
  },
  {
    id: "teamwork",
    title: "Working together",
    description: "Messages, comments, invitations and the notices that follow them.",
    slugs: ["collab-message-list", "collab-comment-thread", "collab-annotation-pins", "collab-invite-people", "collab-share-access", "saas-notification-inbox", "forms-preference-center"],
  },
  {
    id: "back-office",
    title: "Finance and people",
    description: "The month end, the expense claim, the interview and the pay review.",
    slugs: ["finance-expense-review", "finance-reconciliation", "finance-close-checklist", "finance-invoice-composer", "finance-payment-run", "hr-interview-scorecard", "hr-compensation-review", "hr-org-explorer", "legal-signature-request"],
  },
  {
    id: "clinics",
    title: "Clinics and health",
    description: "Results people understand, medicine on time, and the ward at a glance.",
    slugs: ["health-lab-results", "health-symptom-check", "health-medication-plan", "health-vitals-monitor", "health-patient-chart", "health-care-timeline", "health-appointment-finder", "health-intake-form", "health-video-visit", "health-sleep-report", "health-meal-log"],
  },
  {
    id: "homes",
    title: "Homes and property",
    description: "Will the sofa fit, what it costs each month, and what the street is like at three.",
    slugs: ["property-listing", "property-floor-plan", "property-mortgage", "property-compare", "property-area-guide", "property-viewing-scheduler", "property-tenant-portal", "property-maintenance"],
  },
  {
    id: "travel",
    title: "Travel and stays",
    description: "Finding a place, sitting together, and what happens when the flight is cancelled.",
    slugs: ["travel-map-explorer", "stay-card", "stay-gallery", "travel-guest-picker", "travel-flight-search", "travel-fare-calendar", "travel-seat-map", "travel-boarding-pass", "travel-disruption", "trip-planner"],
  },
  {
    id: "restaurants",
    title: "Restaurants and events",
    description: "The menu, the kitchen, the floor on a full Saturday, and the seat you will sit in.",
    slugs: ["food-menu", "food-order-builder", "food-order-tracker", "food-kitchen-display", "food-table-booking", "food-floor-plan", "food-event-tickets", "food-recipe"],
  },
  {
    id: "deliveries",
    title: "Deliveries and warehouses",
    description: "From the shelf to the door, with the late ones found first.",
    slugs: ["ship-tracking", "ship-fleet-map", "ship-route-planner", "ship-dock-schedule", "ship-warehouse-pick", "ship-label-maker", "ship-customs-form"],
  },
  {
    id: "learning",
    title: "Learning",
    description: "Lessons that remember where you stopped, practice that forgives, and marks that add up.",
    slugs: ["learn-course-path", "learn-lesson-player", "learn-flashcards", "learn-quiz", "learn-language-drill", "learn-code-exercise", "learn-classroom", "learn-gradebook", "learn-streak", "learn-certificate"],
  },
  {
    id: "ai",
    title: "Building with AI",
    description: "Making agents, testing them, and showing people what they remember and what they cost.",
    slugs: ["ai-agent-builder", "ai-eval-board", "ai-prompt-library", "ai-memory-manager", "ai-usage-explain", "ai-video-generation"],
  },
  {
    id: "developers",
    title: "For your developers",
    description: "Keys, webhooks, flags and the page everyone opens when something breaks.",
    slugs: ["devtools-api-keys", "devtools-webhook-inspector", "devtools-env-vars", "devtools-feature-flags", "devtools-incident-timeline", "devtools-log-stream", "devtools-release-compare", "devtools-status-page", "saas-integration-manager"],
  },
];
