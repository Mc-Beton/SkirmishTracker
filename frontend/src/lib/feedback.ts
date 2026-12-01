// Feedback from signed-in users (POST /api/feedback, the admin panel /admin/feedback) and unhandled browser
// errors the app reports on its own (POST /api/client-errors).

export const FEEDBACK_TYPES = ["BUG", "IDEA", "QUESTION", "GAME_DATA"] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
export const FEEDBACK_MODULES = ["TOURNAMENTS", "LEAGUES", "LISTS", "GAMES", "ONLINE_GAME", "MAPS", "REPORTS", "ACCOUNT",
  "OTHER"] as const;
export type FeedbackModule = (typeof FEEDBACK_MODULES)[number];
export const FEEDBACK_SEVERITIES = ["BLOCKER", "MAJOR", "MINOR", "COSMETIC"] as const;
export type FeedbackSeverity = (typeof FEEDBACK_SEVERITIES)[number];
export const FEEDBACK_STATUSES = ["NEW", "CONFIRMED", "IN_PROGRESS", "FIXED", "REJECTED", "DUPLICATE"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
/** Badge colour of a status. */
export const STATUS_VARIANT: Record<FeedbackStatus, "default" | "secondary" | "outline" | "success" | "warning" | "destructive"> = {
  NEW: "default", CONFIRMED: "warning", IN_PROGRESS: "warning", FIXED: "success", REJECTED: "outline", DUPLICATE: "outline",
};
export const isClosed = (s: FeedbackStatus) => s === "FIXED" || s === "REJECTED" || s === "DUPLICATE";

/** Collected by the app, never typed by the user. */
export type FeedbackContext = {
  path: string | null;
  system: string | null;
  appVersion: string | null;
  userAgent: string | null;
  viewport: string | null;
  locale: string | null;
  errors: string[];
};
export type MyReport = {
  id: string;
  number: number;
  type: FeedbackType;
  status: FeedbackStatus;
  message: string;
  reply: string | null;
  fixedIn: string | null;
  duplicateOf: number | null;
  hasScreenshot: boolean;
  createdAt: string;
  updatedAt: string;
};
export type AdminReport = MyReport & {
  userId: string | null;
  reporter: string | null;
  module: FeedbackModule;
  severity: FeedbackSeverity | null;
  expected: string | null;
  context: FeedbackContext;
  adminNote: string | null;
};
export type Triage = {
  type: FeedbackType;
  module: FeedbackModule;
  severity: FeedbackSeverity | null;
  status: FeedbackStatus;
  adminNote: string | null;
  reply: string | null;
  duplicateOf: number | null;
  fixedIn: string | null;
};
export type ClientErrorStatus = "OPEN" | "RESOLVED" | "IGNORED";
export type ClientErrorRow = {
  id: string;
  message: string;
  stack: string | null;
  path: string | null;
  appVersion: string | null;
  userAgent: string | null;
  occurrences: number;
  lastUser: string | null;
  status: ClientErrorStatus;
  firstSeen: string;
  lastSeen: string;
};

export const MIN_MESSAGE = 10;
export const MAX_MESSAGE = 5000;
export const MAX_EXPECTED = 2000;
export const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
export const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp"];
/** Fired to open the report dialog from anywhere (e.g. the button on /feedback). */
export const OPEN_FEEDBACK_EVENT = "wb-feedback-open";
/** Fired by the page error boundary (app/error.tsx) with the caught error as `detail`. */
export const BOUNDARY_ERROR_EVENT = "wb-boundary-error";

// ---- last browser errors, kept in memory and attached to a report -------------------------------------------

const MAX_RECENT = 10;
const recent: string[] = [];

export function rememberError(text: string) {
  recent.push(`${new Date().toISOString().slice(11, 19)} ${text.slice(0, 480)}`);
  if (recent.length > MAX_RECENT) recent.shift();
}

export function recentErrors(): string[] {
  return [...recent];
}

/** Noise that is not a bug of the app: browser quirks and errors of scripts from other origins. */
export function isNoise(message: string): boolean {
  return message === "Script error." || message.startsWith("ResizeObserver loop");
}
