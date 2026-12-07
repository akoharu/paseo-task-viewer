import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type agentTeamSendRpc, type agentTeamStatusRpc, agentTeamItemSchema, agentTeamRef } from "../shared/tasks";
import { statusRules } from "./delegate";
import { readTasks } from "./store";

/**
 * Client for the Agent team plugin's local bridge (its webhook listener on 127.0.0.1). Paseo plugins cannot
 * call each other's RPCs, so the Agent team writes its port and a token to tasks-bridge.json in its data folder.
 */

interface Bridge {
  port: number;
  token: string;
}

const OFF = "Turn on the Agent team listener: Agent team → Settings → webhookPort (for example 47811).";

function bridgePath(): string {
  return join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "plugin-data", "agent-team", "tasks-bridge.json");
}

async function readBridge(): Promise<Bridge | null> {
  try {
    const b = JSON.parse(await readFile(bridgePath(), "utf8")) as Partial<Bridge>;
    return b.port && b.token ? { port: b.port, token: b.token } : null;
  } catch {
    return null;
  }
}

async function call(bridge: Bridge, method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 60_000);
  const res = await fetch(`http://127.0.0.1:${bridge.port}${path}`, {
    method,
    headers: { "X-Team-Secret": bridge.token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: abort.signal,
  }).finally(() => clearTimeout(timer));
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* plain text */
  }
  if (!res.ok) throw new Error(((json as { error?: string } | null)?.error ?? text.trim()) || `Agent team: HTTP ${res.status}`);
  return json;
}

export async function sendToAgentTeam(input: RpcInput<typeof agentTeamSendRpc>): Promise<RpcOutput<typeof agentTeamSendRpc>> {
  const bridge = await readBridge();
  if (!bridge) throw new Error(`The Agent team is not reachable. ${OFF}`);
  const task = (await readTasks()).find((t) => t.id === input.taskId);
  if (!task) throw new Error("Task not found. Sync and try again.");
  const out = (await call(bridge, "POST", "/tasks/send", {
    ref: agentTeamRef(task),
    url: task.url ?? "",
    title: task.title,
    description: [task.description, statusRules(task)].filter((s) => s.trim()).join("\n\n"),
    repo: input.projectName || input.projectPath,
    kind: input.kind,
  })) as { created: boolean; skill: string; note: string } & Record<string, unknown>;
  return { item: agentTeamItemSchema.parse(out), created: !!out.created, skill: String(out.skill ?? ""), note: String(out.note ?? "") };
}

export async function agentTeamStatus(input: RpcInput<typeof agentTeamStatusRpc>): Promise<RpcOutput<typeof agentTeamStatusRpc>> {
  const bridge = await readBridge();
  if (!bridge) return { available: false, reason: OFF, items: [] };
  if (!input.refs.length) return { available: true, reason: "", items: [] };
  try {
    const out = await call(bridge, "GET", `/tasks/status?refs=${encodeURIComponent(input.refs.join(","))}`);
    return { available: true, reason: "", items: agentTeamItemSchema.array().parse(out) };
  } catch (e) {
    return { available: false, reason: `The Agent team did not answer (${e instanceof Error ? e.message : String(e)}). Is the plugin running?`, items: [] };
  }
}
