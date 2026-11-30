import type { Prisma } from "@prisma/client";

type SubmissionAuditSnapshotInput = {
  id: string;
  submittedById: string;
  submittedBy: {
    id: string;
    user: { name: string | null; email: string };
  };
  description: string | null;
  status: string;
  reviewedById: string | null;
  reviewedAt: Date | null;
  reviewComment: string | null;
  editedAt: Date | null;
  createdAt: Date;
  files: Array<{
    id: string;
    fileType: string;
    fileName: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
    createdAt: Date;
  }>;
};

export function createSubmissionAuditSnapshot(
  submission: SubmissionAuditSnapshotInput
): Prisma.InputJsonObject {
  return {
    id: submission.id,
    submittedById: submission.submittedById,
    submittedBy: {
      id: submission.submittedBy.id,
      name: submission.submittedBy.user.name,
      email: submission.submittedBy.user.email,
    },
    description: submission.description,
    status: submission.status,
    reviewedById: submission.reviewedById,
    reviewedAt: submission.reviewedAt?.toISOString() ?? null,
    reviewComment: submission.reviewComment,
    editedAt: submission.editedAt?.toISOString() ?? null,
    createdAt: submission.createdAt.toISOString(),
    files: submission.files.map((file) => ({
      id: file.id,
      fileType: file.fileType,
      fileName: file.fileName,
      filePath: file.filePath,
      fileSize: file.fileSize,
      mimeType: file.mimeType,
      createdAt: file.createdAt.toISOString(),
    })),
  };
}
