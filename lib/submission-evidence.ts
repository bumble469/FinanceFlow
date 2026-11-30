// Shared rules for what a task submission must contain.
// Pure (no prisma / no React) so the submit dialog, the edit dialog and the
// API routes all validate against the exact same logic.

export type EvidenceKind = "IMAGE" | "VIDEO" | "DOCUMENT";

export interface EvidenceRequirement {
  requireDescription?: boolean | null;
  requireImages?: boolean | null;
  minImages?: number | null;
  maxImages?: number | null;
  requireVideo?: boolean | null;
  requireDocument?: boolean | null;
  allowMultipleEvidenceTypes?: boolean | null;
}

export interface EvidenceCounts {
  images: number;
  videos: number;
  documents: number;
}

export function evidenceKindOf(mimeType: string): EvidenceKind {
  if (mimeType.startsWith("image/")) return "IMAGE";
  if (mimeType.startsWith("video/")) return "VIDEO";
  return "DOCUMENT";
}

export function countEvidence(kinds: EvidenceKind[]): EvidenceCounts {
  return {
    images: kinds.filter((k) => k === "IMAGE").length,
    videos: kinds.filter((k) => k === "VIDEO").length,
    documents: kinds.filter((k) => k === "DOCUMENT").length,
  };
}

/** True when the task makes at least one kind of evidence file mandatory. */
export function requiresEvidenceFiles(req?: EvidenceRequirement | null): boolean {
  return !!(req?.requireImages || req?.requireVideo || req?.requireDocument);
}

/** Human-readable list of what the submitter has to provide. */
export function describeRequirement(req?: EvidenceRequirement | null): string[] {
  const lines: string[] = [];

  if (req?.requireDescription) lines.push("A description of the work");
  if (req?.requireImages) {
    const min = req.minImages ?? 1;
    const max = req.maxImages;
    lines.push(max ? `${min}–${max} image(s)` : `At least ${min} image(s)`);
  }
  if (req?.requireVideo) lines.push("At least 1 video");
  if (req?.requireDocument) lines.push("At least 1 document/file");

  if (!requiresEvidenceFiles(req)) {
    lines.push(
      lines.length === 0
        ? "No mandatory requirements for this task — a description is enough, and you can optionally attach 1 file."
        : "No evidence files are required — you can optionally attach 1 file."
    );
  }

  return lines;
}

/** Returns an error message, or null when the submission is acceptable. */
export function validateSubmission(
  req: EvidenceRequirement | null | undefined,
  description: string | null | undefined,
  counts: EvidenceCounts
): string | null {
  if (req?.requireDescription && !description?.trim()) {
    return "A description is required for this task";
  }

  const total = counts.images + counts.videos + counts.documents;

  if (!req || !requiresEvidenceFiles(req)) {
    // Nothing mandatory — allow at most one optional file, of any type.
    if (total > 1) {
      return "This task has no mandatory evidence requirement, so you can attach at most 1 file.";
    }
    return null;
  }

  // Reject any evidence type that isn't actually required.
  if (counts.images > 0 && !req.requireImages) {
    return "Images aren't required for this task — remove them or check the requirements.";
  }
  if (counts.videos > 0 && !req.requireVideo) {
    return "A video isn't required for this task — remove it or check the requirements.";
  }
  if (counts.documents > 0 && !req.requireDocument) {
    return "A document isn't required for this task — remove it or check the requirements.";
  }

  if (req.requireImages) {
    const min = req.minImages ?? 1;
    if (counts.images < min) return `At least ${min} image(s) required`;
    if (req.maxImages && counts.images > req.maxImages) {
      return `No more than ${req.maxImages} image(s) allowed`;
    }
  }
  if (req.requireVideo && counts.videos < 1) return "A video is required for this task";
  if (req.requireDocument && counts.documents < 1) return "A document/file is required for this task";

  if (req.allowMultipleEvidenceTypes === false) {
    const typesUsed = [counts.images > 0, counts.videos > 0, counts.documents > 0].filter(Boolean).length;
    if (typesUsed > 1) return "Only one type of evidence is allowed for this task";
  }

  return null;
}
