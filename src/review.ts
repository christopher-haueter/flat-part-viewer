import { lineTotalCents, type QuoteLine } from "./quote.ts";

// The rule this file keeps: a line gets onto the quote only through approve().

export type Status = "waiting" | "approved" | "rejected";
export type ApprovedLine = QuoteLine & { id: number };

export type Review = {
  suggestion: QuoteLine | null;
  status: Status;
  lines: ApprovedLine[];
  /** What to go back to, newest last. */
  past: { action: "approval" | "removal"; lines: ApprovedLine[]; suggestion: QuoteLine | null }[];
  nextId: number;
};

export const emptyReview: Review = { suggestion: null, status: "waiting", lines: [], past: [], nextId: 1 };

/** Puts up a new suggestion. It always starts out waiting. */
export const suggest = (review: Review, suggestion: QuoteLine | null): Review => ({
  ...review,
  suggestion,
  status: "waiting",
});

export function edit(review: Review, changes: { description: string; unitCents: number }): Review {
  if (!review.suggestion || review.status !== "waiting") return review;
  return { ...review, suggestion: { ...review.suggestion, ...changes, edited: true } };
}

const remember = (review: Review, action: "approval" | "removal"): Review["past"] => [
  ...review.past,
  { action, lines: review.lines, suggestion: review.suggestion },
];

export function approve(review: Review): Review {
  if (!review.suggestion || review.status !== "waiting") return review;
  return {
    ...review,
    status: "approved",
    lines: [...review.lines, { ...review.suggestion, id: review.nextId }],
    past: remember(review, "approval"),
    nextId: review.nextId + 1,
  };
}

export const reject = (review: Review): Review =>
  review.suggestion && review.status === "waiting" ? { ...review, status: "rejected" } : review;

export const reconsider = (review: Review): Review =>
  review.status === "rejected" ? { ...review, status: "waiting" } : review;

export const removeLine = (review: Review, id: number): Review => ({
  ...review,
  lines: review.lines.filter((line) => line.id !== id),
  past: remember(review, "removal"),
});

/** Takes back the last approval or removal. */
export function undo(review: Review): Review {
  const last = review.past.at(-1);
  if (!last) return review;
  const sameSuggestion = last.action === "approval" && last.suggestion === review.suggestion;
  return {
    ...review,
    lines: last.lines,
    past: review.past.slice(0, -1),
    status: sameSuggestion ? "waiting" : review.status,
  };
}

export const totalCents = (review: Review): number =>
  review.lines.reduce((sum, line) => sum + lineTotalCents(line), 0);
