import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// Non-secret preferences. API tokens are stored separately on the daemon and never sent to clients.
export const preferencesSchema = z.object({
  clickupEnabled: z.boolean().default(true),
  // Comma-separated ClickUp workspace (team) IDs. Empty means every workspace the token can see.
  clickupTeamIds: z.string().default(""),
  // Comma-separated ClickUp list IDs. Empty means every list.
  clickupListIds: z.string().default(""),
  linearEnabled: z.boolean().default(true),
  // Comma-separated Linear team keys such as "ENG". Empty means every team.
  linearTeamKeys: z.string().default(""),
  // 0 turns the automatic sync off.
  syncIntervalMinutes: z.number().int().min(0).max(1440).default(15),
  defaultProvider: z.string().default("claude"),
  defaultModel: z.string().default(""),
  defaultMode: z.enum(["local", "worktree"]).default("worktree"),
  // Paseo project used for the last delegation, preselected next time.
  defaultProjectId: z.string().default(""),
  // Last permission mode and thinking level used to start an agent. Used when the provider or model supports them.
  defaultPermissionModeId: z.string().default(""),
  defaultThinkingOptionId: z.string().default(""),
  // Skills picked for the last delegation, picked again next time when they still exist.
  defaultSkills: z.array(z.string()).default([]),
  // Pre-filled as extra instructions in every delegation form.
  agentInstructions: z.string().default(""),
  // Shows fictional sample data instead of your real tasks and projects, for screenshots and trying the plugin.
  demoMode: z.boolean().default(false),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const taskViewerSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 1,
  schema: preferencesSchema,
});

export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

// Fictional repositories shown in the delegate form in demo mode, so screenshots do not show real project names.
export const DEMO_REPOSITORIES = ["acme/billing-service", "acme/mobile-app", "acme/web"];
