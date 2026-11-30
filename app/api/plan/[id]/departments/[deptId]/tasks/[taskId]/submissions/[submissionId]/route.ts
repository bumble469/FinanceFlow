import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { notify, getAllPlanUserIds } from "@/lib/notify";
import { randomUUID } from "crypto";
import { saveFile, MAX_FILE_SIZE } from "@/lib/storage";
import { getSubmissionRights } from "@/lib/permissions";
import { createSubmissionAuditSnapshot } from "@/lib/submission-audit";
import {
  evidenceKindOf,
  countEvidence,
  validateSubmission,
  type EvidenceKind,
} from "@/lib/submission-evidence";

type Params = {
  params: Promise<{ id: string; deptId: string; taskId: string; submissionId: string }>;
};

// ─── review (approve / request changes) ─────────────────────────────────

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; deptId: string; taskId: string; submissionId: string }> }
) {
  try {
    const { id: workItemId, deptId, taskId, submissionId } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const member = await prisma.workItemMember.findUnique({
      where: { workItemId_userId: { workItemId, userId: user.sub } },
    });
    if (!member) return NextResponse.json({ error: "Not a member of this plan" }, { status: 403 });

    let canApprove = member.role === "ADMIN" || member.role === "CO_ADMIN";
    if (!canApprove && member.role === "MANAGER") {
      const inDept = await prisma.departmentMember.findFirst({
        where: { workItemMemberId: member.id, departmentId: deptId },
      });
      canApprove = !!inDept;
    }
    if (!canApprove && member.role === "CO_MANAGER") {
      const perms = member.permissions as any;
      const inDept = await prisma.departmentMember.findFirst({
        where: { workItemMemberId: member.id, departmentId: deptId },
      });
      canApprove = !!inDept && perms?.canApproveTaskSubmissions === true;
    }
    if (!canApprove) {
      return NextResponse.json({ error: "You don't have permission to review submissions" }, { status: 403 });
    }

    const submission = await prisma.taskSubmission.findUnique({
      where: { id: submissionId },
      include: { task: true },
    });
    if (!submission || submission.taskId !== taskId) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }
    if (submission.status !== "PENDING") {
      return NextResponse.json({ error: "Submission already reviewed" }, { status: 400 });
    }

    const body = await req.json();
    const { action, reviewComment } = body as { action: "APPROVE" | "REJECT"; reviewComment?: string };

    if (!action || !["APPROVE", "REJECT"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
    if (action === "REJECT" && !reviewComment?.trim()) {
      return NextResponse.json({ error: "A rejection reason is required" }, { status: 400 });
    }

    await prisma.taskSubmission.update({
      where: { id: submissionId },
      data: {
        status: action === "APPROVE" ? "APPROVED" : "REJECTED",
        reviewedById: member.id,
        reviewedAt: new Date(),
        reviewComment: reviewComment?.trim() || null,
      },
    });

    await prisma.task.update({
      where: { id: taskId },
      data: { status: action === "APPROVE" ? "COMPLETED" : "CHANGES_REQUESTED" },
    });

    const submitter = await prisma.workItemMember.findUnique({
      where: { id: submission.submittedById },
      select: { userId: true },
    });

    if (action === "APPROVE") {
      const recipients = await getAllPlanUserIds(workItemId, user.sub);
      await notify({
        workItemId,
        userIds: recipients,
        scope: "GENERAL",
        type: "TASK_COMPLETED",
        title: "Task completed",
        message: `"${submission.task.title}" was approved and marked complete`,
        entityType: "task",
        entityId: taskId,
      });
    } else if (submitter) {
      await notify({
        workItemId,
        userIds: [submitter.userId],
        scope: "PERSONAL",
        type: "TASK_SUBMISSION_REJECTED",
        title: "Changes requested",
        message: `Your submission for "${submission.task.title}" needs changes: ${reviewComment}`,
        entityType: "task",
        entityId: taskId,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH .../submissions/[submissionId]] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ─── shared lookup for edit / remove ────────────────────────────────────

async function resolveSubmission(
  planId: string,
  deptId: string,
  taskId: string,
  submissionId: string,
  userId: string
) {
  const member = await prisma.workItemMember.findUnique({
    where: { workItemId_userId: { workItemId: planId, userId } },
    select: { id: true, role: true, user: { select: { name: true, email: true } } },
  });
  if (!member) {
    return { error: NextResponse.json({ error: "Not a member of this plan" }, { status: 403 }) };
  }

  const submission = await prisma.taskSubmission.findUnique({
    where: { id: submissionId },
    include: {
      files: true,
      submittedBy: { select: { id: true, user: { select: { name: true, email: true } } } },
      task: { include: { requirement: true } },
    },
  });
  if (
    !submission ||
    submission.taskId !== taskId ||
    submission.task.workItemId !== planId ||
    submission.task.departmentId !== deptId
  ) {
    return { error: NextResponse.json({ error: "Submission not found" }, { status: 404 }) };
  }

  const inDepartment =
    member.role === "MANAGER"
      ? !!(await prisma.departmentMember.findFirst({
          where: { workItemMemberId: member.id, departmentId: deptId },
          select: { id: true },
        }))
      : false;

  const rights = getSubmissionRights({
    role: member.role,
    isOwnSubmission: submission.submittedById === member.id,
    inDepartment,
  });

  return { member, submission, rights };
}

async function isLatestSubmission(taskId: string, submissionId: string) {
  const latest = await prisma.taskSubmission.findFirst({
    where: { taskId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  return latest?.id === submissionId;
}

// ─── edit a submission ──────────────────────────────────────────────────
// multipart/form-data: description, files (new), removeFileIds (repeatable)

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: workItemId, deptId, taskId, submissionId } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const resolved = await resolveSubmission(workItemId, deptId, taskId, submissionId, user.sub);
    if ("error" in resolved) return resolved.error;
    const { member, submission, rights } = resolved;

    if (!rights.canEdit) {
      return NextResponse.json(
        {
          error: rights.canRemove
            ? "You can remove other people's submissions, but only the person who submitted (or a department manager) can edit them"
            : "Only the person who submitted this work (or a department manager) can edit it",
        },
        { status: 403 }
      );
    }

    if (!(await isLatestSubmission(taskId, submissionId))) {
      return NextResponse.json({ error: "Only the latest submission can be edited" }, { status: 400 });
    }

    if (submission.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only submissions that are still awaiting review can be edited" },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const description = (formData.get("description") as string | null)?.trim() || null;
    const newFiles = (formData.getAll("files") as (File | string)[]).filter(
      (f): f is File => typeof f !== "string"
    );
    const removeIds = new Set(formData.getAll("removeFileIds").map(String));

    const existingIds = new Set(submission.files.map((f) => f.id));
    for (const id of removeIds) {
      if (!existingIds.has(id)) {
        return NextResponse.json({ error: "Invalid file selection" }, { status: 400 });
      }
    }

    if (newFiles.some((f) => f.size > MAX_FILE_SIZE)) {
      return NextResponse.json({ error: "Each file must be 4 MB or smaller" }, { status: 400 });
    }

    // Re-check the task's requirements against what the submission will look like after the edit
    const keptFiles = submission.files.filter((f) => !removeIds.has(f.id));
    const kinds: EvidenceKind[] = [
      ...keptFiles.map((f) => f.fileType as EvidenceKind),
      ...newFiles.map((f) => evidenceKindOf(f.type)),
    ];
    const evidenceError = validateSubmission(submission.task.requirement, description, countEvidence(kinds));
    if (evidenceError) {
      return NextResponse.json({ error: evidenceError }, { status: 400 });
    }

    // Upload new files first so a storage failure leaves the submission untouched
    const saved: { url: string; file: File }[] = [];
    for (const file of newFiles) {
      const safeName = `${randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { url } = await saveFile(
        `${workItemId}/tasks/${taskId}/submissions/${submission.id}/${safeName}`,
        file
      );
      saved.push({ url, file });
    }

    const editedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.taskSubmissionFile.deleteMany({
        where: { id: { in: [...removeIds] }, submissionId: submission.id },
      });
      for (const { url, file } of saved) {
        await tx.taskSubmissionFile.create({
          data: {
            submissionId: submission.id,
            fileType: evidenceKindOf(file.type),
            fileName: file.name,
            filePath: url,
            fileSize: file.size,
            mimeType: file.type,
          },
        });
      }

      const updatedSubmission = await tx.taskSubmission.update({
        where: { id: submission.id },
        data: { description, editedAt },
        include: {
          submittedBy: { select: { id: true, user: { select: { name: true, email: true } } } },
          reviewedBy: { select: { id: true, user: { select: { name: true } } } },
          files: true,
        },
      });

      await tx.taskSubmissionAuditEvent.create({
        data: {
          taskId,
          submissionId,
          action: "EDITED",
          actorId: member.id,
          actorName: member.user.name || member.user.email,
          actorEmail: member.user.email,
          actorRole: member.role,
          before: createSubmissionAuditSnapshot(submission),
          after: createSubmissionAuditSnapshot(updatedSubmission),
        },
      });

      return updatedSubmission;
    });

    // Reviewers should know the work under review changed (skip when a reviewer made the edit)
    if (submission.submittedById === member.id) {
      const approverUserIds = (
        await prisma.workItemMember.findMany({
          where: {
            workItemId,
            OR: [
              { role: { in: ["ADMIN", "CO_ADMIN"] } },
              { role: "MANAGER", departmentMembers: { some: { departmentId: deptId } } },
            ],
          },
          select: { userId: true },
        })
      ).map((m) => m.userId);

      await notify({
        workItemId,
        userIds: approverUserIds.filter((uid) => uid !== user.sub),
        scope: "GENERAL",
        type: "TASK_SUBMITTED",
        title: "Submission updated",
        message: `${user.name ?? "A member"} updated their submission for "${submission.task.title}"`,
        entityType: "task",
        entityId: taskId,
      });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error("[PUT .../submissions/[submissionId]] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ─── remove a submission ────────────────────────────────────────────────

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const { id: workItemId, deptId, taskId, submissionId } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const resolved = await resolveSubmission(workItemId, deptId, taskId, submissionId, user.sub);
    if ("error" in resolved) return resolved.error;
    const { submission, rights } = resolved;

    if (!rights.canRemove) {
      return NextResponse.json({ error: "You don't have permission to remove this submission" }, { status: 403 });
    }

    if (!(await isLatestSubmission(taskId, submissionId))) {
      return NextResponse.json({ error: "Only the latest submission can be removed" }, { status: 400 });
    }

    if (submission.status === "APPROVED") {
      return NextResponse.json(
        { error: "An approved submission can't be removed — the task was completed with it" },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.taskSubmissionAuditEvent.create({
        data: {
          taskId,
          submissionId,
          action: "REMOVED",
          actorId: resolved.member.id,
          actorName: resolved.member.user.name || resolved.member.user.email,
          actorEmail: resolved.member.user.email,
          actorRole: resolved.member.role,
          before: createSubmissionAuditSnapshot(submission),
        },
      }),
      prisma.taskSubmission.delete({ where: { id: submission.id } }),
    ]);

    // Keep the task status honest: it was SUBMITTED / CHANGES_REQUESTED because of this submission
    let taskStatus = submission.task.status as string;
    if (submission.task.status === "SUBMITTED" || submission.task.status === "CHANGES_REQUESTED") {
      const remaining = await prisma.taskSubmission.findMany({
        where: { taskId },
        orderBy: { createdAt: "desc" },
        select: { status: true },
      });

      const next = remaining.some((s) => s.status === "PENDING")
        ? "SUBMITTED"
        : remaining[0]?.status === "REJECTED"
          ? "CHANGES_REQUESTED"
          : "IN_PROGRESS";

      if (next !== submission.task.status) {
        await prisma.task.update({ where: { id: taskId }, data: { status: next } });
      }
      taskStatus = next;
    }

    return NextResponse.json({ success: true, taskStatus });
  } catch (error) {
    console.error("[DELETE .../submissions/[submissionId]] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
