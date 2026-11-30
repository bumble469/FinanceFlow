import { describe, expect, it } from "vitest";
import { createSubmissionAuditSnapshot } from "./submission-audit";

describe("createSubmissionAuditSnapshot", () => {
  it("preserves submission identity, content, timestamps, submitter and evidence paths", () => {
    const snapshot = createSubmissionAuditSnapshot({
      id: "submission-1",
      submittedById: "member-1",
      submittedBy: {
        id: "member-1",
        user: { name: "Alex", email: "alex@example.com" },
      },
      description: "Original work",
      status: "PENDING",
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
      editedAt: null,
      createdAt: new Date("2026-11-28T10:00:00.000Z"),
      files: [
        {
          id: "file-1",
          fileType: "IMAGE",
          fileName: "evidence.png",
          filePath: "/api/files/plan/tasks/task/submissions/submission-1/evidence.png",
          fileSize: 1234,
          mimeType: "image/png",
          createdAt: new Date("2026-11-28T10:01:00.000Z"),
        },
      ],
    });

    expect(snapshot).toEqual({
      id: "submission-1",
      submittedById: "member-1",
      submittedBy: { id: "member-1", name: "Alex", email: "alex@example.com" },
      description: "Original work",
      status: "PENDING",
      reviewedById: null,
      reviewedAt: null,
      reviewComment: null,
      editedAt: null,
      createdAt: "2026-11-28T10:00:00.000Z",
      files: [
        {
          id: "file-1",
          fileType: "IMAGE",
          fileName: "evidence.png",
          filePath: "/api/files/plan/tasks/task/submissions/submission-1/evidence.png",
          fileSize: 1234,
          mimeType: "image/png",
          createdAt: "2026-11-28T10:01:00.000Z",
        },
      ],
    });
  });
});
