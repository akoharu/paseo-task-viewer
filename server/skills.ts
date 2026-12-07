// Lists the skills an agent can load right now, read fresh from the skill folders on every call.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SkillInfo } from "../shared/tasks";

type Folder = { dir: string; scope: SkillInfo["scope"] };

// Where each agent looks for skills. Claude Code reads .claude/skills; Codex and pi read .agents/skills.
function foldersFor(provider: string, projectPath: string): Folder[] {
  const home = homedir();
  const claude: Folder[] = [
    { dir: join(projectPath, ".claude", "skills"), scope: "project" },
    { dir: join(home, ".claude", "skills"), scope: "user" },
  ];
  const others: Folder[] = [
    { dir: join(projectPath, ".agents", "skills"), scope: "project" },
    { dir: join(home, ".agents", "skills"), scope: "user" },
    ...(provider === "codex" ? [{ dir: join(home, ".codex", "skills"), scope: "user" as const }] : []),
    ...(provider === "pi" ? [{ dir: join(home, ".pi", "agent", "skills"), scope: "user" as const }] : []),
  ];
  return provider === "claude" ? claude : others;
}

function readFrontmatter(file: string): { name: string; description: string } | null {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end < 0) return null;
  const fields: Record<string, string> = {};
  let key: string | null = null;
  for (const line of text.slice(3, end).split("\n")) {
    const m = /^([A-Za-z0-9_-]+):\s?(.*)$/.exec(line);
    if (m) {
      key = m[1]!;
      fields[key] = m[2]!.replace(/^["']|["']$/g, "").replace(/^[>|]-?$/, "").trim();
    } else if (key && /^\s+/.test(line)) {
      fields[key] = `${fields[key]} ${line.trim()}`.trim();
    }
  }
  return fields.name ? { name: fields.name, description: fields.description ?? "" } : null;
}

function readFolder(folder: Folder, out: Map<string, SkillInfo>): void {
  let names: string[] = [];
  try {
    names = readdirSync(folder.dir);
  } catch {
    return;
  }
  for (const entry of names) {
    const path = join(folder.dir, entry);
    // claude.ai account skills live one level deeper: synced/<account>/<skill>.
    if (entry === "synced" && folder.scope === "user" && !existsSync(join(path, "SKILL.md"))) {
      for (const bucket of safeList(path)) {
        for (const skill of safeList(join(path, bucket))) addSkill(join(path, bucket, skill), "claude-ai", out);
      }
      continue;
    }
    addSkill(path, folder.scope, out);
  }
}

function safeList(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function addSkill(path: string, scope: SkillInfo["scope"], out: Map<string, SkillInfo>): void {
  const file = join(path, "SKILL.md");
  try {
    if (!statSync(file).isFile()) return;
  } catch {
    return; // empty folder or broken link
  }
  const meta = readFrontmatter(file);
  if (!meta) return;
  // The first folder wins, so a project skill hides a user skill with the same name, as the agents do.
  if (out.has(meta.name)) return;
  let real = file;
  try {
    real = realpathSync(file);
  } catch {
    // keep the link path
  }
  out.set(meta.name, { name: meta.name, description: meta.description, scope, path: real });
}

export function listSkills(provider: string, projectPath: string): SkillInfo[] {
  const out = new Map<string, SkillInfo>();
  for (const folder of foldersFor(provider, projectPath)) readFolder(folder, out);
  const order = { project: 0, user: 1, "claude-ai": 2 } as const;
  return [...out.values()].sort((a, b) => order[a.scope] - order[b.scope] || a.name.localeCompare(b.name));
}

// Fictional skills for demo mode, so screenshots never show real skill names.
export function demoSkills(): SkillInfo[] {
  const skill = (name: string, description: string, scope: SkillInfo["scope"]): SkillInfo => ({
    name,
    description,
    scope,
    path: `/demo/skills/${name}/SKILL.md`,
  });
  return [
    skill("run-e2e", "Runs the end-to-end tests for one page. Use when the user changes a page.", "project"),
    skill("billing-rules", "Explains proration, retries, and refunds in Billing v2. Use for billing changes.", "project"),
    skill("review-migration", "Reviews a database migration for locks, data loss, and rollback.", "user"),
    skill("release-notes", "Writes short release notes from merged pull requests.", "user"),
    skill("incident-triage", "Collects logs, deploys, and error counts for a production incident.", "user"),
    skill("prove-then-ship", "Proves a change works end to end before it ships.", "user"),
    skill("brand-voice", "Writes in the company brand voice for customer-facing text.", "claude-ai"),
  ];
}
