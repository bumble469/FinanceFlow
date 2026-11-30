"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Upload, X, FileText, Image as ImageIcon, Video, Info, Pencil, Undo2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useSnackbar } from "@/lib/useSnackbar";
import { TaskRequirement } from "@/lib/types";
import {
  evidenceKindOf,
  countEvidence,
  describeRequirement,
  requiresEvidenceFiles,
  validateSubmission,
  type EvidenceKind,
} from "@/lib/submission-evidence";

const MAX_FILE_SIZE = 4 * 1024 * 1024; // keep in sync with lib/storage.ts

interface ExistingFile {
  id: string;
  fileType: EvidenceKind;
  fileName: string;
  filePath: string;
}

interface Props {
  planId: string;
  deptId: string;
  taskId: string;
  taskTitle: string;
  submission: {
    id: string;
    description: string | null;
    files: ExistingFile[];
  };
  requirement?: TaskRequirement | null;
  onUpdated?: () => void;
  trigger?: React.ReactNode;
}

function IconFor({ kind }: { kind: EvidenceKind }) {
  if (kind === "IMAGE") return <ImageIcon className="h-3.5 w-3.5 shrink-0" />;
  if (kind === "VIDEO") return <Video className="h-3.5 w-3.5 shrink-0" />;
  return <FileText className="h-3.5 w-3.5 shrink-0" />;
}

export function EditSubmissionDialog({
  planId,
  deptId,
  taskId,
  taskTitle,
  submission,
  requirement,
  onUpdated,
  trigger,
}: Props) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState(submission.description ?? "");
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { show } = useSnackbar();

  const hasAnyEvidenceRequirement = requiresEvidenceFiles(requirement);
  const keptFiles = submission.files.filter((f) => !removedIds.has(f.id));

  function handleOpenChange(next: boolean) {
    if (next) {
      // always start from what's currently saved
      setDescription(submission.description ?? "");
      setRemovedIds(new Set());
      setNewFiles([]);
      setError(null);
    }
    setOpen(next);
  }

  function toggleRemoveExisting(id: string) {
    setRemovedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    setError(null);

    const rejected: string[] = [];
    const tooLarge: string[] = [];
    const accepted: File[] = [];

    for (const f of Array.from(list)) {
      const kind = evidenceKindOf(f.type);
      const allowed = !hasAnyEvidenceRequirement
        ? true
        : (kind === "IMAGE" && requirement?.requireImages) ||
          (kind === "VIDEO" && requirement?.requireVideo) ||
          (kind === "DOCUMENT" && requirement?.requireDocument);

      if (!allowed) rejected.push(f.name);
      else if (f.size > MAX_FILE_SIZE) tooLarge.push(f.name);
      else accepted.push(f);
    }

    const problems: string[] = [];
    if (rejected.length > 0) {
      problems.push(
        `"${rejected.join('", "')}" ${rejected.length > 1 ? "aren't" : "isn't"} an accepted evidence type for this task.`
      );
    }
    if (tooLarge.length > 0) {
      problems.push(`"${tooLarge.join('", "')}" ${tooLarge.length > 1 ? "are" : "is"} larger than 4 MB.`);
    }
    if (problems.length > 0) setError(problems.join(" "));

    setNewFiles((prev) => (hasAnyEvidenceRequirement ? [...prev, ...accepted] : accepted.length > 0 ? [accepted[0]] : prev));
  }

  async function handleSave() {
    const validationError = validateSubmission(
      requirement,
      description,
      countEvidence([...keptFiles.map((f) => f.fileType), ...newFiles.map((f) => evidenceKindOf(f.type))])
    );
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);

    setSaving(true);
    try {
      const form = new FormData();
      form.append("description", description.trim());
      removedIds.forEach((id) => form.append("removeFileIds", id));
      newFiles.forEach((f) => form.append("files", f));

      await authClient.request(
        `/api/plan/${planId}/departments/${deptId}/tasks/${taskId}/submissions/${submission.id}`,
        { method: "PUT", data: form, headers: { "Content-Type": "multipart/form-data" } }
      );

      show("Submission updated", "success");
      setOpen(false);
      onUpdated?.();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to update submission");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs cursor-pointer">
            <Pencil className="h-3 w-3" />
            Edit
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Submission</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <p className="text-sm text-muted-foreground">
            Editing the submission for <span className="font-medium text-foreground">"{taskTitle}"</span>. Saving
            updates its date and time.
          </p>

          <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <Info className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">This task requires:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {describeRequirement(requirement).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>
              Description {requirement?.requireDescription && <span className="text-destructive">*</span>}
            </Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What did you complete?"
              rows={3}
              className="resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <Label>
              Evidence {hasAnyEvidenceRequirement && <span className="text-destructive">*</span>}
              {!hasAnyEvidenceRequirement && <span className="text-muted-foreground font-normal">(optional)</span>}
            </Label>

            {submission.files.length > 0 && (
              <div className="space-y-1.5">
                {submission.files.map((f) => {
                  const removed = removedIds.has(f.id);
                  return (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-sm"
                    >
                      <span className={`flex items-center gap-2 truncate ${removed ? "line-through opacity-50" : ""}`}>
                        <IconFor kind={f.fileType} />
                        <span className="truncate">{f.fileName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleRemoveExisting(f.id)}
                        title={removed ? "Keep this file" : "Remove this file"}
                        className="cursor-pointer text-muted-foreground hover:text-foreground"
                      >
                        {removed ? <Undo2 className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border p-4 text-center hover:bg-muted/50">
              <Upload className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                {hasAnyEvidenceRequirement ? "Click to add more evidence" : "Click to attach a file (max 1)"}
              </span>
              <input
                type="file"
                multiple={hasAnyEvidenceRequirement}
                accept={
                  hasAnyEvidenceRequirement
                    ? [
                        requirement?.requireImages ? "image/*" : "",
                        requirement?.requireVideo ? "video/*" : "",
                        requirement?.requireDocument
                          ? ".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,application/pdf"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(",")
                    : undefined
                }
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            {newFiles.length > 0 && (
              <div className="space-y-1.5">
                {newFiles.map((f, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-md border border-dashed border-primary/40 px-3 py-1.5 text-sm"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <IconFor kind={evidenceKindOf(f.type)} />
                      <span className="truncate">{f.name}</span>
                      <span className="text-xs text-muted-foreground">new</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="cursor-pointer text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={saving} className="cursor-pointer">
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving} className="cursor-pointer">
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
