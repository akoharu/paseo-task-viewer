import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const taskSourceSchema = z.enum(["manual", "clickup", "linear"]);
export type TaskSource = z.infer<typeof taskSourceSchema>;

// A normalized status group, so ClickUp and Linear statuses can share filters and colors.
export const statusGroupSchema = z.enum(["todo", "in_progress", "review", "done", "canceled"]);
export type StatusGroup = z.infer<typeof statusGroupSchema>;

export const ticketStatusSchema = z.object({
  name: z.string(),
  group: statusGroupSchema,
});
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

export const delegationModeSchema = z.enum(["local", "worktree"]);
export type DelegationMode = z.infer<typeof delegationModeSchema>;

export const assignmentSchema = z.object({
  agentId: z.string(),
  workspaceId: z.string(),
  projectName: z.string(),
  mode: delegationModeSchema,
  branch: z.string().nullable(),
  provider: z.string(),
  // Labels of the permission mode and thinking level the agent started with. Null for older agents.
  modeLabel: z.string().nullable().default(null),
  thinkingLabel: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type Assignment = z.infer<typeof assignmentSchema>;

// A Linear cycle. Current, past, or upcoming is computed from the dates when shown, so it stays right between syncs.
export const cycleSchema = z.object({
  number: z.number(),
  name: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
});
export type Cycle = z.infer<typeof cycleSchema>;

export const taskSchema = z.object({
  id: z.string(),
  source: taskSourceSchema,
  externalId: z.string().nullable(),
  identifier: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  url: z.string().nullable(),
  status: z.string(),
  statusGroup: statusGroupSchema,
  statusColor: z.string().nullable(),
  // Statuses the ticket can move to in its source system. Empty for manual tasks.
  availableStatuses: z.array(ticketStatusSchema),
  container: z.string().nullable(),
  priority: z.string().nullable(),
  // 1 = urgent, 2 = high, 3 = normal/medium, 4 = low, null = no priority.
  // Defaults keep tasks saved by 0.1.0 readable.
  priorityRank: z.number().int().min(1).max(4).nullable().default(null),
  // Date-only ("2026-11-03") for Linear, a full ISO timestamp for ClickUp.
  dueDate: z.string().nullable(),
  cycle: cycleSchema.nullable().default(null),
  // The Linear project the issue belongs to.
  project: z.object({ id: z.string(), name: z.string() }).nullable().default(null),
  // When the ticket was created in ClickUp or Linear. Null for manual tasks and tasks saved before 0.6.0.
  remoteCreatedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
  syncedAt: z.string().nullable(),
  // True when the ticket left your assigned queue: unassigned, filtered out, deleted, or no access.
  missing: z.boolean(),
  assignments: z.array(assignmentSchema),
});
export type Task = z.infer<typeof taskSchema>;

export const syncStateSchema = z.object({
  running: z.boolean(),
  lastRunAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  errors: z.array(z.string()),
});
export type SyncState = z.infer<typeof syncStateSchema>;

const taskListOutput = z.object({ tasks: z.array(taskSchema), sync: syncStateSchema });
export type TaskListOutput = z.infer<typeof taskListOutput>;

export const listTasksRpc = defineRpc({
  name: "tasks.list",
  input: z.object({}),
  output: taskListOutput,
});

export const syncTasksRpc = defineRpc({
  name: "tasks.sync",
  input: z.object({}),
  output: taskListOutput,
});

export const createTaskRpc = defineRpc({
  name: "tasks.create",
  input: z.object({
    title: z.string().trim().min(1),
    description: z.string(),
    url: z.string().trim().nullable(),
  }),
  output: z.object({ task: taskSchema }),
});

export const updateTaskRpc = defineRpc({
  name: "tasks.update",
  input: z.object({
    id: z.string(),
    title: z.string().trim().min(1).optional(),
    description: z.string().optional(),
    statusGroup: statusGroupSchema.optional(),
  }),
  output: z.object({ task: taskSchema }),
});

export const deleteTaskRpc = defineRpc({
  name: "tasks.delete",
  input: z.object({ id: z.string() }),
  output: z.object({ deleted: z.boolean() }),
});

export const delegateTaskRpc = defineRpc({
  name: "tasks.delegate",
  input: z.object({
    taskId: z.string(),
    projectId: z.string(),
    projectName: z.string(),
    projectPath: z.string(),
    mode: delegationModeSchema,
    // Local mode: empty means "stay on the current branch". Worktree mode: required.
    branch: z.string().trim(),
    baseBranch: z.string().trim(),
    provider: z.string().min(1),
    model: z.string(),
    // Provider mode such as "plan" or "bypassPermissions", and model thinking level such as "high".
    // Empty means the provider or model default.
    modeId: z.string(),
    modeLabel: z.string(),
    thinkingOptionId: z.string(),
    thinkingLabel: z.string(),
    extraInstructions: z.string(),
  }),
  output: z.object({ agentId: z.string(), workspaceId: z.string(), task: taskSchema }),
});

export const credentialProviderSchema = z.enum(["clickup", "linear"]);
export type CredentialProvider = z.infer<typeof credentialProviderSchema>;

const credentialStatus = z.object({
  configured: z.boolean(),
  origin: z.enum(["env", "saved"]).nullable(),
});

export const credentialStatusRpc = defineRpc({
  name: "credentials.status",
  input: z.object({}),
  output: z.object({ clickup: credentialStatus, linear: credentialStatus }),
});

export const saveCredentialRpc = defineRpc({
  name: "credentials.save",
  input: z.object({ provider: credentialProviderSchema, token: z.string().trim().nullable() }),
  output: z.object({ saved: z.boolean() }),
});

export const testCredentialRpc = defineRpc({
  name: "credentials.test",
  input: z.object({ provider: credentialProviderSchema }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});

export const SOURCE_LABELS: Record<TaskSource, string> = {
  manual: "Manual",
  clickup: "ClickUp",
  linear: "Linear",
};

export const STATUS_GROUP_LABELS: Record<StatusGroup, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
  canceled: "Canceled",
};

export function isOpenStatus(group: StatusGroup): boolean {
  return group !== "done" && group !== "canceled";
}

// Turns "ENG-123" + "Fix login redirect" into "eng-123-fix-login-redirect".
export function suggestBranchName(task: Pick<Task, "identifier" | "title">): string {
  const base = [task.identifier, task.title].filter(Boolean).join(" ");
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= 60) return slug || "task";
  // Cut at the last whole word that fits, not in the middle of a word.
  const cut = slug.slice(0, 61);
  const lastHyphen = cut.lastIndexOf("-");
  return (lastHyphen > 0 ? cut.slice(0, lastHyphen) : slug.slice(0, 60)).replace(/-+$/g, "");
}

export type CycleState = "current" | "past" | "upcoming";

export function cycleState(cycle: Cycle, now = Date.now()): CycleState {
  if (now < Date.parse(cycle.startsAt)) return "upcoming";
  if (now >= Date.parse(cycle.endsAt)) return "past";
  return "current";
}

export function cycleLabel(cycle: Cycle): string {
  return cycle.name ? `Cycle ${cycle.number}: ${cycle.name}` : `Cycle ${cycle.number}`;
}

// Reads "2026-11-03" as a local calendar date, so it does not shift a day in western time zones.
export function parseDueDate(value: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  return new Date(value);
}

// ---------- Agent team (the agent-team plugin, through its local bridge) ----------

export const agentTeamKindSchema = z.enum(["auto", "code", "ops", "review"]);
export type AgentTeamKind = z.infer<typeof agentTeamKindSchema>;

export const agentTeamItemSchema = z.object({
  ref: z.string(),
  key: z.string(),
  status: z.string(),
  needKind: z.string().default(""),
  question: z.string().default(""),
  kind: z.string().default(""),
  title: z.string().default(""),
});
export type AgentTeamItem = z.infer<typeof agentTeamItemSchema>;

export const agentTeamSendRpc = defineRpc({
  name: "agent-team.send",
  input: z.object({ taskId: z.string(), kind: agentTeamKindSchema, projectName: z.string(), projectPath: z.string() }),
  output: z.object({ item: agentTeamItemSchema, created: z.boolean(), skill: z.string(), note: z.string() }),
});

export const agentTeamStatusRpc = defineRpc({
  name: "agent-team.status",
  input: z.object({ refs: z.array(z.string()).max(200) }),
  // available false: the Agent team plugin or its listener is off; reason says what to do.
  output: z.object({ available: z.boolean(), reason: z.string(), items: z.array(agentTeamItemSchema) }),
});

/** The ticket id the Agent team uses as the item key. */
export function agentTeamRef(task: Pick<Task, "identifier" | "id">): string {
  return task.identifier || task.id;
}
