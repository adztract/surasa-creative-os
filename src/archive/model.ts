export const COMPLETION_SOURCES = ["WhatsApp", "Verbal", "Other"] as const;
export type CompletionSource = (typeof COMPLETION_SOURCES)[number];

export interface CompletionDetails {
  completedOn: string;
  source: CompletionSource;
  notes: string;
  resources: string[];
}

export const MAX_FINAL_IMAGES = 4;
