import type { AgentKind } from "@shared/contracts/agent.ts";
import type {
  PierCommand,
  PierCommandErrorCode,
  PierCommandResult,
} from "@shared/contracts/commands.ts";
import type { PanelSnapshot, WindowInfo } from "@shared/contracts/events.ts";
import { AGENT_TERMINAL_EXIT_PRESENTATION } from "@shared/contracts/ghostty-host-copy.ts";
import {
  type PanelContext,
  panelContextSchema,
  panelDisplaySchema,
  panelKindSchema,
} from "@shared/contracts/panel.ts";
import type { ProjectPreferences } from "@shared/contracts/preferences.ts";
import type { RendererCommandResult } from "@shared/contracts/renderer-command.ts";
import type { TaskPanelRef } from "@shared/contracts/tasks.ts";
import type {
  ResolvedTerminalLaunchOptions,
  TerminalLaunchOptions,
} from "@shared/contracts/terminal/launch.ts";
import { nativeTerminalProcesses } from "../../ipc/terminal/process/registry.ts";
import { resolveAgentLaunch } from "../../services/agents/launch.ts";
import type { LocalEnvironmentService } from "../../services/local-environments-service.ts";
import { resolveProjectEnvForSpawn } from "../../services/process-environment/resolve-project-env.ts";
import type {
  ProcessEnvironmentResolveRequest,
  ProcessEnvironmentService,
} from "../../services/process-environment-service.ts";
import type { RendererCommandService } from "../../services/renderer-command-service.ts";
import { wrapAndRegisterLaunch } from "../../services/terminal-launch-wrap/index.ts";
import { commandFailure, commandSuccess } from "../command-results.ts";
import {
  asRecord,
  booleanValue,
  numberValue,
  stringValue,
} from "../command-value.ts";
import {
  rendererTerminalOpenCommand,
  type TerminalOpenOptions,
} from "../terminal-open-renderer-command.ts";
import {
  matchingWindows,
  orderedWindows,
  resolveCommandWindow,
} from "../window-routing.ts";

export interface PanelCommandServices {
  agentRuntimeIndex?: {
    listMachine(): {
      entries: ReadonlyArray<{ agentId?: string; panelId?: string }>;
    };
  };
  localEnvironments: Pick<
    LocalEnvironmentService,
    "resolveForWorktree" | "resolveProject"
  >;
  panelContexts: {
    recordRecent(context: PanelContext): Promise<void>;
    resolveForPath(path: string): Promise<PanelContext>;
  };
  preferences: {
    read(): Promise<ProjectPreferences>;
  };
  processEnvironment: ProcessEnvironmentService;
  rendererCommand: RendererCommandService;
  terminalLaunches: {
    consume(
      launchId: string
    ):
      | Promise<ResolvedTerminalLaunchOptions | null>
      | ResolvedTerminalLaunchOptions
      | null;
    discard(launchId: string): Promise<void> | void;
    read(
      launchId: string
    ):
      | Promise<ResolvedTerminalLaunchOptions | null>
      | ResolvedTerminalLaunchOptions
      | null;
    register(launch: ResolvedTerminalLaunchOptions): Promise<string> | string;
  };
  terminalProfiles: {
    resolve(
      profileId: string
    ):
      | Promise<ResolvedTerminalLaunchOptions | null>
      | ResolvedTerminalLaunchOptions
      | null;
  };
  window: {
    list(): WindowInfo[];
  };
}

interface GlobalPanelSnapshot extends PanelSnapshot {
  recordId: string;
  windowFocused: boolean;
  windowId: string;
  windowIndex: number;
}

interface PanelListSnapshot {
  errors: Array<{
    code?: PierCommandErrorCode | undefined;
    message: string;
    recordId?: string | undefined;
    windowId?: string | undefined;
  }>;
  panels: GlobalPanelSnapshot[];
}

function normalizePanelSnapshot(
  raw: unknown,
  windowInfo: WindowInfo,
  windowIndex: number
): GlobalPanelSnapshot | null {
  const record = asRecord(raw);
  if (!record) {
    return null;
  }
  const id = stringValue(record, "id") ?? stringValue(record, "panelId");
  if (!id) {
    return null;
  }
  const rawKind = stringValue(record, "kind");
  const parsedKind = panelKindSchema.safeParse(rawKind);
  const kind = parsedKind.success ? parsedKind.data : "web";
  const active = booleanValue(record, "active");
  const component = stringValue(record, "component");
  const context = panelContextSchema.safeParse(record.context);
  const display = panelDisplaySchema.safeParse(record.display);
  const rawParams = asRecord(record.params);
  return {
    groupIndex: numberValue(record, "groupIndex", 0),
    id,
    kind,
    recordId: windowInfo.recordId,
    tabCount: numberValue(record, "tabCount", 1),
    tabIndex: numberValue(record, "tabIndex", 0),
    windowFocused: windowInfo.focused,
    windowId: windowInfo.id,
    windowIndex,
    ...(active === undefined ? {} : { active }),
    ...(component ? { component } : {}),
    ...(context.success ? { context: context.data } : {}),
    ...(display.success ? { display: display.data } : {}),
    ...(rawParams ? { params: rawParams } : {}),
  };
}

function mergeTerminalLaunchCommandAndCwd(
  launch: TerminalLaunchOptions,
  profile: ResolvedTerminalLaunchOptions | null
): ResolvedTerminalLaunchOptions {
  return {
    ...(profile?.agentId && { agentId: profile.agentId }),
    ...(profile?.command && { command: profile.command }),
    ...(profile?.cwd && { cwd: profile.cwd }),
    ...(launch.agentId && { agentId: launch.agentId }),
    ...(launch.command && { command: launch.command }),
    ...(launch.cwd && { cwd: launch.cwd }),
  };
}

function optionalEnv(
  env: Record<string, string>
): Pick<ResolvedTerminalLaunchOptions, "env"> | Record<string, never> {
  return Object.keys(env).length > 0 ? { env } : {};
}

/** ok:false ⇒ unknown agent (catalog miss) → invalid_command. */
type AgentLaunchResult =
  | { ok: true; launch: ResolvedTerminalLaunchOptions }
  | { ok: false };

async function resolveAgentLaunchBase(
  agentId: AgentKind,
  services: Pick<PanelCommandServices, "preferences">
): Promise<AgentLaunchResult> {
  const prefs = await services.preferences.read();
  const launch = resolveAgentLaunch({
    agentId,
    override: prefs.agentCommandOverrides?.[agentId],
    agentDefaultArgs: prefs.agentDefaultArgs,
    agentDefaultEnv: prefs.agentDefaultEnv,
    agentPermissionMode: prefs.agentPermissionMode,
  });
  return launch === null ? { ok: false } : { ok: true, launch };
}

interface ResolvedLaunchBase {
  launchBase: ResolvedTerminalLaunchOptions;
  profile: ResolvedTerminalLaunchOptions | null;
}

async function resolveTerminalLaunchBase(
  rawLaunch: TerminalLaunchOptions,
  services: Pick<PanelCommandServices, "preferences" | "terminalProfiles">
): Promise<ResolvedLaunchBase | { error: string }> {
  const profile = rawLaunch.profileId
    ? await services.terminalProfiles.resolve(rawLaunch.profileId)
    : null;
  if (rawLaunch.profileId && !profile) {
    return { error: `unknown terminal profile: ${rawLaunch.profileId}` };
  }
  let launchBase = mergeTerminalLaunchCommandAndCwd(rawLaunch, profile);
  // Explicit command / profile command wins; only resolve agent when neither set.
  if (!launchBase.command && launchBase.agentId) {
    const result = await resolveAgentLaunchBase(launchBase.agentId, services);
    if (!result.ok) {
      return { error: `unknown agent: ${launchBase.agentId}` };
    }
    launchBase = { ...launchBase, ...result.launch };
  }
  return { launchBase, profile };
}

function dataWithWindowId(
  data: unknown,
  windowId: string
): Record<string, unknown> {
  const record = asRecord(data);
  return {
    ...(record ?? {}),
    windowId,
  };
}

function resolveTerminalOpenTarget(
  command: Extract<PierCommand, { type: "terminal.open" }>,
  services: PanelCommandServices,
  reusePanel: TerminalOpenOptions["reusePanel"]
) {
  const windowId = reusePanel?.windowId ?? command.windowId;
  return resolveCommandWindow(windowId, services, {
    requireStableDefault: !windowId,
  });
}

export async function listPanels(
  command: Extract<PierCommand, { type: "panel.list" }>,
  services: PanelCommandServices
): Promise<PanelListSnapshot> {
  const windows = orderedWindows(services.window.list());
  const targetWindows = matchingWindows(windows, command.windowId);
  const errors: PanelListSnapshot["errors"] = [];
  if (command.windowId && targetWindows.length === 0) {
    errors.push({
      code: "not_found",
      message: `window not found: ${command.windowId}`,
      windowId: command.windowId,
    });
  }

  const panels: GlobalPanelSnapshot[] = [];
  for (const windowInfo of targetWindows) {
    const windowIndex = windows.findIndex(
      (candidate) => candidate.id === windowInfo.id
    );
    const result = await services.rendererCommand.execute({
      type: "panel.list",
      windowId: windowInfo.id,
    });
    if (!result.ok) {
      errors.push({
        code: result.error.code,
        message: result.error.message,
        recordId: windowInfo.recordId,
        windowId: windowInfo.id,
      });
      continue;
    }
    if (!Array.isArray(result.data)) {
      errors.push({
        code: "platform_unavailable",
        message: "renderer returned invalid panel list",
        recordId: windowInfo.recordId,
        windowId: windowInfo.id,
      });
      continue;
    }
    for (const rawPanel of result.data) {
      const snapshot = normalizePanelSnapshot(
        rawPanel,
        windowInfo,
        windowIndex >= 0 ? windowIndex : 0
      );
      if (snapshot) {
        panels.push(snapshot);
      }
    }
  }
  return { errors, panels };
}

export async function executePanelListCommand(
  requestId: string,
  command: Extract<PierCommand, { type: "panel.list" }>,
  services: PanelCommandServices
): Promise<PierCommandResult> {
  if (command.windowId) {
    const result = await services.rendererCommand.execute(command);
    if (result.ok) {
      return commandSuccess(requestId, result.data);
    }
    return commandFailure(
      requestId,
      result.error.code ?? "platform_unavailable",
      result.error.message
    );
  }
  return commandSuccess(requestId, await listPanels(command, services));
}

export async function executeTerminalOpenCommand(
  requestId: string,
  command: Extract<PierCommand, { type: "terminal.open" }>,
  services: PanelCommandServices,
  options: TerminalOpenOptions & {
    onTaskCreated?: (ref: TaskPanelRef) => void;
  } = {}
): Promise<PierCommandResult> {
  const target = resolveTerminalOpenTarget(
    command,
    services,
    options.reusePanel
  );
  if (!target.window) {
    return commandFailure(
      requestId,
      target.code ?? (command.windowId ? "not_found" : "platform_unavailable"),
      target.error ?? "no renderer window available"
    );
  }

  const electronWindowId = options.task && target.window.electronWindowId;
  const rendererCurrent =
    electronWindowId && nativeTerminalProcesses.rendererGuard(electronWindowId);
  const rawLaunch = command.launch ?? {};
  const resolved = await resolveTerminalLaunchBase(rawLaunch, services);
  if ("error" in resolved) {
    return commandFailure(requestId, "invalid_command", resolved.error);
  }
  const { launchBase, profile } = resolved;
  const context = launchBase.cwd
    ? await services.panelContexts.resolveForPath(launchBase.cwd)
    : undefined;
  const projectEnv = await resolveProjectEnvForSpawn({
    cwd: launchBase.cwd,
    localEnvironments: services.localEnvironments,
    projectRootPath: context?.projectRootPath,
  });
  const environmentRequest: ProcessEnvironmentResolveRequest = {
    ...(launchBase.env ? { agentEnv: launchBase.env } : {}),
    cwd: launchBase.cwd,
    ...(options.clientEnv ? { clientEnv: options.clientEnv } : {}),
    ...(rawLaunch.env ? { explicitEnv: rawLaunch.env } : {}),
    ...(profile?.env ? { profileEnv: profile.env } : {}),
    ...(projectEnv ? { projectEnv } : {}),
    projectRootPath: context?.projectRootPath,
    source: options.source ?? "terminal",
  };
  const resolvedEnvironment =
    await services.processEnvironment.resolve(environmentRequest);
  const launch: ResolvedTerminalLaunchOptions = {
    ...launchBase,
    ...optionalEnv(resolvedEnvironment.env),
  };
  const launchId = await wrapAndRegisterLaunch(launch, (next) =>
    services.terminalLaunches.register(next)
  );
  if (rendererCurrent && !rendererCurrent()) {
    await services.terminalLaunches.discard(launchId);
    return commandFailure(
      requestId,
      "platform_unavailable",
      "renderer lost before task launch"
    );
  }
  let result: RendererCommandResult;
  try {
    const open = rendererTerminalOpenCommand({
      command,
      context,
      launchId,
      options: {
        ...options,
        ...(command.initialInput === undefined
          ? {}
          : { initialInput: command.initialInput }),
        ...(launch.agentId
          ? { exitPresentation: AGENT_TERMINAL_EXIT_PRESENTATION }
          : {}),
      },
      windowId: target.window.id,
    });
    result = electronWindowId
      ? await services.rendererCommand.execute(open, {
          taskLaunch: { electronWindowId, onCreated: options.onTaskCreated },
        })
      : await services.rendererCommand.execute(open);
  } catch (err) {
    await services.terminalLaunches.discard(launchId);
    throw err;
  }
  if (!result.ok) {
    await services.terminalLaunches.discard(launchId);
    return commandFailure(
      requestId,
      result.error.code ?? "platform_unavailable",
      result.error.message
    );
  }
  if (context) {
    const recent = services.panelContexts.recordRecent(context);
    if (options.task)
      recent.catch((error: unknown) =>
        console.error("[tasks] record panel context failed:", error)
      );
    else await recent;
  }
  return commandSuccess(
    requestId,
    dataWithWindowId(result.data, target.window.id)
  );
}

export async function executePanelFocusCommand(
  requestId: string,
  command: Extract<PierCommand, { type: "panel.focus" }>,
  services: PanelCommandServices
): Promise<PierCommandResult> {
  if (command.windowId) {
    const result = await services.rendererCommand.execute(command);
    if (result.ok) {
      return commandSuccess(requestId, result.data);
    }
    return commandFailure(
      requestId,
      result.error.code ?? "platform_unavailable",
      result.error.message
    );
  }

  const snapshot = await listPanels({ type: "panel.list" }, services);
  if (snapshot.errors.length > 0) {
    return commandFailure(
      requestId,
      "platform_unavailable",
      "panel list incomplete; pass --window"
    );
  }
  const matches = snapshot.panels.filter(
    (panel) => panel.id === command.panelId
  );
  if (matches.length === 0) {
    return commandFailure(
      requestId,
      "not_found",
      `panel not found: ${command.panelId}`
    );
  }
  if (matches.length > 1) {
    return commandFailure(
      requestId,
      "invalid_command",
      `panel id is ambiguous: ${command.panelId}; pass --window`
    );
  }
  const match = matches[0];
  if (!match) {
    return commandFailure(
      requestId,
      "not_found",
      `panel not found: ${command.panelId}`
    );
  }

  const result = await services.rendererCommand.execute({
    ...command,
    windowId: match.windowId,
  });
  if (!result.ok) {
    return commandFailure(
      requestId,
      result.error.code ?? "platform_unavailable",
      result.error.message
    );
  }
  const record = asRecord(result.data);
  return commandSuccess(requestId, {
    ...(record ?? {}),
    windowId: match.windowId,
  });
}
