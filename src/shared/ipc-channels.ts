/**
 * Pier IPC channel 常量 — main ↔ renderer 跨进程通信的单 source of truth.
 *
 * 命名规范: `pier://<domain>:<action>`
 */
export const PIER = {
  // command router facade
  COMMAND_EXECUTE: "pier://command:execute",
  /** Canvas `pier/host` invoke — authorized as client kind `canvas`, not desktop-renderer. */
  CANVAS_COMMAND_EXECUTE: "pier://canvas:command-execute",
  EXTERNAL_NAVIGATION_OPEN: "pier://external-navigation:open",
  APP_QUIT_DECISION: "pier://app-quit:decision",
  // git watch (订阅/退订;事件本身经 PIER_BROADCAST.GIT_CHANGED 广播)
  GIT_WATCH_START: "pier://git:watch-start",
  GIT_WATCH_STOP: "pier://git:watch-stop",
  // file watch (订阅/退订;事件本身经 PIER_BROADCAST.FILE_CHANGED 广播)
  FILE_WATCH_START: "pier://file:watch-start",
  FILE_WATCH_STOP: "pier://file:watch-stop",
  FILE_PICK_SAVE_TARGET: "pier://file:pick-save-target",
  FILE_PREVIEW_RUNTIME_ACQUIRE: "pier://file-preview-runtime:acquire",
  FILE_PREVIEW_RUNTIME_REVOKE: "pier://file-preview-runtime:revoke",
  FILE_PREVIEW_TICKET_ISSUE: "pier://file-preview-ticket:issue",
  FILE_PREVIEW_TICKET_RELEASE: "pier://file-preview-ticket:release",
  HTML_PREVIEW_TICKET_ISSUE: "pier://html-preview-ticket:issue",
  HTML_PREVIEW_TICKET_RELEASE: "pier://html-preview-ticket:release",
  HTML_PREVIEW_TICKET_TOUCH: "pier://html-preview-ticket:touch",
  MEDIA_PREVIEW_ABSOLUTE_ISSUE: "pier://media-preview-absolute:issue",
  MEDIA_PREVIEW_ABSOLUTE_RELEASE: "pier://media-preview-absolute:release",
  // file path + content query (start/cancel invoke + directed event send;
  // mirrors FILE_WATCH_START/STOP style but delivers ranked path results /
  // content hits via `FILE_QUERY_EVENT` so single-command payloads stay bounded).
  FILE_QUERY_START: "pier://file-query:start",
  FILE_QUERY_CANCEL: "pier://file-query:cancel",
  FILE_QUERY_EVENT: "pier://file-query:event",
  // LSP stdio host (typescript-language-server): ensure/send/close + directed messages.
  LSP_SESSION_ENSURE: "pier://lsp:session-ensure",
  LSP_SESSION_SEND: "pier://lsp:session-send",
  LSP_SESSION_CLOSE: "pier://lsp:session-close",
  LSP_SESSION_CLOSED: "pier://lsp:session-closed",
  LSP_SESSION_MESSAGE: "pier://lsp:session-message",
  LSP_POLICY_CHANGED: "pier://lsp:policy-changed",
  LSP_LANGUAGE_TOOLS_REQUEST: "pier://lsp:language-tools-request",
  /** Settings: core + dynamic provider binary discovery status. */
  LSP_CATALOG_STATUS: "pier://lsp:catalog-status",
  /** Resolve CSS @import package/relative specifier for Go to Definition. */
  LSP_RESOLVE_CSS_IMPORT: "pier://lsp:resolve-css-import",
  // window
  WINDOW_CLOSE_CURRENT: "pier://window:close-current",
  WINDOW_CONTEXT: "pier://window:context",
  WINDOW_RELOAD: "pier://window:reload",
  WINDOW_RENDERER_BOOT_CHALLENGE: "pier://window:renderer-boot-challenge",
  WINDOW_RENDERER_BOOT_REQUEST: "pier://window:renderer-boot-request",
  WINDOW_RENDERER_READY: "pier://window:renderer-ready",
  WINDOW_RENDERER_RUNTIME_FAILURE: "pier://window:renderer-runtime-failure",
  // renderer → main plugin RPC invoke channel. Separate from PIER.COMMAND_EXECUTE
  // so plugin RPC is NEVER reachable from CLI local-control or capability-only
  // command authorization (design §7.0 / §7.3).
  PLUGIN_RPC_INVOKE: "pier://plugin-rpc:invoke",
  PLUGIN_RENDERER_ACTIVATION_REPORT: "pier://plugin:renderer-activation-report",
  PLUGIN_SANDBOX_AUDIT: "pier://plugin:sandbox-audit",
  ENVIRONMENT_PICK_PROJECT_DIRECTORY:
    "pier://environment:pick-project-directory",
  // Pier 资源快照（renderer 拉取式轮询;Canvas useSystemResources）
  PIER_RESOURCE_SNAPSHOT: "pier://pier-resource:snapshot",
  // 跨插件 API 等价成本聚合快照的初值拉取（增量走 PIER_BROADCAST.USAGE_DATA_CHANGED）。
  USAGE_DATA_SNAPSHOT: "pier://usage-data:snapshot",
  // 触发所有注册源的 rescan + 广播；画布 usageData.refresh 的宿主入口。
  USAGE_DATA_REFRESH_ALL: "pier://usage-data:refresh-all",
  // Agent Runtime Index：本机 agent 投影 list / focus（独立 invoke，不进 PierCommand）。
  AGENT_RUNTIME_INDEX_LIST: "pier://agent-runtime-index:list",
  AGENT_RUNTIME_INDEX_FOCUS: "pier://agent-runtime-index:focus",
  AGENT_RUNTIME_INDEX_FOCUS_WAITING: "pier://agent-runtime-index:focusWaiting",
  // macOS：打开系统设置「文件和文件夹」
  FILES_OPEN_FOLDER_PERMISSION_SETTINGS:
    "pier://files:open-folder-permission-settings",
  // 系统通知：权限快照 / 测试 / 打开系统设置
  SYSTEM_NOTIFICATION_PERMISSION: "pier://notification:permission",
  SYSTEM_NOTIFICATION_TEST: "pier://notification:test",
  SYSTEM_NOTIFICATION_OPEN_SETTINGS: "pier://notification:open-settings",
  // renderer 直发系统通知（历史 wire 值，改值会破坏滚动升级期的 preload/main 配对）
  SYSTEM_NOTIFICATION_SHOW: "pier:notification:system",
  // 统一消息中心：snapshot pull + 系统事件上报 + 已读/DND 写操作
  NOTIFICATION_CENTER_SNAPSHOT: "pier://notification-center:snapshot",
  NOTIFICATION_CENTER_REPORT: "pier://notification-center:report",
  NOTIFICATION_CENTER_MARK_READ: "pier://notification-center:mark-read",
  NOTIFICATION_CENTER_MARK_READ_BY_KEY:
    "pier://notification-center:mark-read-by-key",
  NOTIFICATION_CENTER_MARK_ALL_READ: "pier://notification-center:mark-all-read",
  NOTIFICATION_CENTER_SET_DND: "pier://notification-center:set-dnd",
  /**
   * 命令面板 hover 主题/风格预览：renderer → main 请求广播到其它窗。
   * 不落盘；落盘仍走 preferences.update。
   */
  THEME_PREVIEW_VISUAL: "pier://theme:preview-visual",
  /**
   * renderer → main：同步 nativeTheme.themeSource + 窗口兜底底色。
   * 历史 wire 值，改值会破坏滚动升级期的 preload/main 配对。
   */
  THEME_SET_NATIVE_CHROME: "pier:theme:set-native-chrome",
  // renderer 上报终端输入路由诊断；main 校验并写入已有 diagnostics JSONL。
  TERMINAL_INPUT_ROUTING_DIAGNOSTIC: "pier://terminal:input-routing-diagnostic",
  /** renderer → main：任务 spawn / TaskRuns / RC 诊断，写入 diagnostics JSONL。 */
  TASK_RUNTIME_DIAGNOSTIC: "pier://task:runtime-diagnostic",
  /**
   * renderer → main：hang 排查 breadcrumb（关 panel / 磁盘冲突等）。
   * main 落 diagnostics JSONL 并保留每窗环形缓冲，unresponsive 时一并带出。
   */
  RENDERER_HANG_BREADCRUMB: "pier://renderer:hang-breadcrumb",
  // 主进程向当前文档发探测，preload 在同一 JS 主线程上应答。
  RENDERER_PING: "pier://renderer:ping",
  RENDERER_PONG: "pier://renderer:pong",
  HOST_CATALOG_SNAPSHOT: "pier://host-catalog:snapshot",
  HOST_CATALOG_ENSURE_FRESH: "pier://host-catalog:ensureFresh",
} as const;

export const PIER_BROADCAST = {
  // main 端应用菜单请求 renderer 打开/关闭命令面板.
  COMMAND_PALETTE_TOGGLE_REQUEST: "pier://command-palette:toggle-request",
  // main 端应用菜单请求当前 workspace 新建 terminal panel.
  NEW_TERMINAL_REQUEST: "pier://panel:new-terminal-request",
  // main 端应用菜单 / 原生快捷键请求 renderer 打开设置.
  SETTINGS_OPEN_REQUEST: "pier://settings:open-request",
  // main 端应用菜单请求 renderer 执行已注册命令（查找下一个、下一标签等）。
  MENU_COMMAND_REQUEST: "pier://menu:command-request",
  // main 端应用菜单请求 renderer 打开当前终端搜索栏.
  TERMINAL_SEARCH_OPEN_REQUEST: "pier://terminal:search-open-request",
  // 偏好更新后广播完整快照给每个 renderer.
  PREFERENCES_CHANGED: "pier:preferences:changed",
  /**
   * 命令面板 hover 主题/风格视觉预览（不落盘）。
   * payload: { theme, stylePresetId }；main 排除 sender。
   */
  THEME_VISUAL_PREVIEW: "pier://theme:visual-preview",
  /**
   * OS / nativeTheme 外观变化（payload ThemeSystemAppearancePayload）。
   * 偏好为跟随系统时 renderer 用它重解 light/dark；不落盘。
   */
  THEME_SYSTEM_APPEARANCE: "pier://theme:system-appearance",
  // 原生窗口几何变化后触发 renderer 补发 overlay / native view layout.
  WINDOW_LAYOUT_PULSE: "pier:window:layout-pulse",
  // OS 级窗口 key-window 聚焦变化 (main → 该窗 renderer, payload WindowFocusChangedPayload).
  // 勿用 DOM window blur/focus：原生终端 firstResponder 时 document.hasFocus() 为 false。
  /** All live windows with `title` (OS / relocate / Index). */
  WINDOW_CHANGED: "pier://window:changed",
  WINDOW_FOCUS_CHANGED: "pier://window:focus-changed",
  // 终端工作目录变更广播 (main → renderer).
  TERMINAL_CWD_CHANGED: "pier://terminal:cwd-changed",
  // 终端超链接激活广播 (main → renderer).
  TERMINAL_OPEN_URL: "pier://terminal:open-url",
  // 终端标题变更广播 (main → renderer).
  TERMINAL_TITLE_CHANGED: "pier://terminal:title-changed",
  // Ghostty 在已退出进程的 surface 上收到用户关闭确认。
  TERMINAL_SURFACE_CLOSE_REQUEST: "pier://terminal:surface-close-request",
  // Ghostty SHOW_CHILD_EXITED（宿主已拦截英文 buffer 文案）→ renderer inject。
  TERMINAL_CHILD_EXITED: "pier://terminal:child-exited",
  // 终端结果查看终态（agent/task end）→ renderer EndState store。
  TERMINAL_END_STATE_CHANGED: "pier://terminal:end-state-changed",
  // 命令面板 MRU 变更广播 (main → renderer, payload MruState).
  COMMAND_PALETTE_MRU_CHANGED: "pier://command-palette-mru:changed",
  // git 变更广播 (main → renderer, payload GitChangeEvent).
  GIT_CHANGED: "pier://git:changed",
  // 文件系统变更广播 (main → renderer, payload FileWatchEvent).
  FILE_CHANGED: "pier://file:changed",
  // 插件 registry 变更广播 (main → renderer, payload PluginRegistryListResult).
  // main 在插件 setEnabled / registry refresh 后发送最新快照给所有窗口.
  PLUGINS_CHANGED: "pier://plugins:changed",
  // renderer 下发的 presentation 已被 native 同步应用 (main → renderer,
  // payload { rendererSequence })，用于 resize 撤占位的精确握手。
  TERMINAL_PRESENTATION_APPLIED: "pier:terminal:presentation-applied",
  // Ghostty 已把当前实例、当前尺寸的 IOSurface 与原生遮罩原子提交。
  TERMINAL_FRAME_COMMITTED: "pier://terminal:frame-committed",
  // 终端状态栏用户覆盖变更后广播完整快照 (main → renderer, payload TerminalStatusBarPrefs).
  TERMINAL_STATUS_BAR_PREFS_CHANGED: "pier://terminal-status-bar:prefs-changed",
  // 全部 task run 的窗口级控制快照（运行控制浮层唯一数据源）。
  TASKS_RUNS_CHANGED: "pier://tasks:runs-changed",
  // 插件设置变更广播 (main → renderer, payload PluginSettingsChangedPayload).
  PLUGIN_SETTINGS_CHANGED: "pier://plugin-settings:changed",
  // 应用退出确认请求 (main → renderer, payload AppQuitConfirmationRequest).
  APP_QUIT_REQUESTED: "pier://app-quit:requested",
  // 主体更新状态变更广播 (main → renderer, payload AppUpdateSnapshot).
  APP_UPDATE_CHANGED: "pier://app-update:changed",
  // 前台面板活动统一广播 (main → 所有 renderer, payload ForegroundActivityBroadcast).
  // Unified aggregator: agent/task/shell/idle 四态归一, per-panel 唯一 activity。
  FOREGROUND_ACTIVITY_CHANGED: "pier://foreground-activity:changed",
  // main → renderer plugin event broadcast. Sent to all Pier windows;
  // renderer runtime filters by pluginId before dispatching to plugin
  // subscribers. Payload MUST NOT include secret material (design §7.3).
  PLUGIN_RPC_EVENT: "pier://plugin-rpc:event",
  // local environment 域变更广播 (main → 所有 renderer, payload LocalEnvironmentState).
  ENVIRONMENTS_CHANGED: "pier://environments:changed",
  // 工作树创建的真实后台阶段。payload 只含随机操作标识与阶段，
  // 不广播项目路径、分支名或脚本输出。
  WORKTREE_CREATE_PROGRESS: "pier://worktree-create:progress",
  // Agent CLI install/update live progress (main → all renderer).
  AGENT_LIFECYCLE_PROGRESS: "pier://agent-lifecycle:progress",
  // 跨插件成本聚合快照增量 (main → 所有 renderer, payload UsageAggregateSnapshot).
  USAGE_DATA_CHANGED: "pier://usage-data:changed",
  // Agent Runtime Index 本机快照推送 (main → 所有 renderer, payload AgentRuntimeIndexSnapshot)。
  // 与 FA 本窗过滤广播独立；勿复用 FOREGROUND_ACTIVITY_CHANGED。
  AGENT_RUNTIME_INDEX_CHANGED: "pier://agent-runtime-index:changed",
  // Index focus 失败反馈（如通知 click）；payload AgentRuntimeFocusResult（仅非 ok）。
  AGENT_RUNTIME_FOCUS_FEEDBACK: "pier://agent-runtime-index:focus-feedback",
  // Attention 系统通知不可用（权限拒绝等）；payload { reason }
  AGENT_ATTENTION_DEGRADED: "pier://agent-attention:degraded",
  // 系统通知权限探针快照变化；payload SystemNotificationPermissionSnapshot
  SYSTEM_NOTIFICATION_PERMISSION_CHANGED:
    "pier://notification:permission-changed",
  // Attention 内置提示音：单窗播放指令；payload { soundId }
  ATTENTION_SOUND_PLAY: "pier://attention-sound:play",
  // 项目技能状态失效 (main → 所有 renderer, payload { projectIdentity, observedRevision })
  PROJECT_SKILLS_INVALIDATED: "pier://project-skills:invalidated",
  // Live Modules 编译/失效广播 (main → 所有 renderer, payload LiveModuleEvent)。
  LIVE_MODULES_CHANGED: "pier://live-modules:changed",
  // 统一消息中心快照广播 (main → 所有 renderer, payload NotificationCenterSnapshot)。
  NOTIFICATION_CENTER_CHANGED: "pier://notification-center:changed",
  // 形态 B 消息 toast：main 单窗投递（payload AppNotification）；禁止全窗广播。
  NOTIFICATION_CENTER_MESSAGE_TOAST: "pier://notification-center:message-toast",
  HOST_CATALOG_CHANGED: "pier://host-catalog:changed",
  // 统一评论项目快照广播 (main → 所有 renderer, payload CommentProjectSnapshot)。
  // main CommentsService 唯一写方；renderer 镜像 store 按 worktreeKey 路由 + seq 守卫。
  COMMENTS_CHANGED: "pier://comments:changed",
  // 插件数据投影变更：宿主仅转发 manifest 已声明键的事件（设计 §4.1）。
  PLUGIN_DATA_CHANGED: "pier://plugin-data:changed",
  /**
   * 跨窗面板拖拽的 live 落点预览。payload PanelTransferOverlayPreview；
   * 全窗广播，各 renderer 按 windowId 决定藏 sticky 层或画目标覆盖层。
   */
  PANEL_TRANSFER_OVERLAY_PREVIEW: "pier://panel-transfer:overlay-preview",
} as const;

export type PierCommand = (typeof PIER)[keyof typeof PIER];

/** preload on() 订阅白名单 — 不在此列的通道不转发. */
export const ALLOWED_RENDERER_CHANNELS: readonly string[] = [
  ...Object.values(PIER_BROADCAST),
  // 非 broadcast 但 renderer 需订阅的通道
  "pier:terminal:request-context-menu",
  "pier:terminal:focus-request",
  "pier:terminal:initial-input-failed",
  "pier:terminal:search-state",
  "pier:keybinding:forward",
  "pier:keybinding:modifier-state",
  "pier:renderer-command",
  "pier:terminal-debug:collect-renderer-snapshot",
  PIER.FILE_QUERY_EVENT,
];
