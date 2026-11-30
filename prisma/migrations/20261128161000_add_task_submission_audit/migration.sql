CREATE TYPE "TaskSubmissionAuditAction" AS ENUM ('EDITED', 'REMOVED');

CREATE TABLE "task_submission_audit_events" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "action" "TaskSubmissionAuditAction" NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "actorRole" "MemberRole" NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_submission_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "task_submission_audit_events_taskId_createdAt_idx"
    ON "task_submission_audit_events"("taskId", "createdAt");
CREATE INDEX "task_submission_audit_events_submissionId_idx"
    ON "task_submission_audit_events"("submissionId");

ALTER TABLE "task_submission_audit_events"
    ADD CONSTRAINT "task_submission_audit_events_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_submission_audit_events"
    ADD CONSTRAINT "task_submission_audit_events_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "work_item_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
