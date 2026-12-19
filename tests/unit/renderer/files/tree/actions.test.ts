import type {
  RendererPluginAction,
  RendererPluginActionInvocation,
  RendererPluginContext,
} from "@plugins/api/renderer.ts";
import {
  FILES_COPY_PATH_COMMAND_ID,
  FILES_COPY_PATH_WITH_RANGE_COMMAND_ID,
  FILES_COPY_RELATIVE_PATH_COMMAND_ID,
  FILES_DELETE_COMMAND_ID,
  FILES_FILE_PANEL_ID,
  FILES_NEW_FILE_COMMAND_ID,
  FILES_NEW_FOLDER_COMMAND_ID,
  FILES_RENAME_COMMAND_ID,
  FILES_REVEAL_COMMAND_ID,
} from "@plugins/builtin/files/manifest.ts";
import {
  clearFilesDocumentStore,
  createUntitledDocument,
  getDocument,
} from "@plugins/builtin/files/renderer/document/store.ts";
import type { FileEditorController } from "@plugins/builtin/files/renderer/editor/controller.ts";
import type {
  FilesNamePromptOptions,
  FilesNamePromptOutcome,
} from "@plugins/builtin/files/renderer/panel/name-prompt.tsx";
import { createFilesTreeActions } from "@plugins/builtin/files/renderer/tree/actions.ts";
import {
  clearFileTreeSidebarCache,
  registerFilesTreeInstance,
} from "@plugins/builtin/files/renderer/tree/registry.ts";
import {
  addFilesTreeEntry,
  clearFilesTreeStore,
  getFilesTreeSnapshot,
  subscribeFilesTreeSession,
} from "@plugins/builtin/files/renderer/tree/store.ts";
import { FILES_EDITOR_DEFAULT_EOL_SETTING_KEY } from "@plugins/builtin/files/settings.ts";
import type { FileEntry } from "@shared/contracts/file.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

const showFilesNamePromptMock = vi.hoisted(() =>
  vi.fn<
    (
      context: RendererPluginContext,
      options: FilesNamePromptOptions
    ) => Promise<FilesNamePromptOutcome>
  >()
);

vi.mock("@plugins/builtin/files/renderer/panel/name-prompt.tsx", () => ({
  showFilesNamePrompt: showFilesNamePromptMock,
}));

const ROOT = "/repo";
const ORIGINAL_CLIPBOARD_DESCRIPTOR = Object.getOwnPropertyDescriptor(
  globalThis.navigator,
  "clipboard"
);

function file(path: string): FileEntry {
  return { kind: "file", path, root: ROOT };
}

function directory(path: string): FileEntry {
  return { kind: "directory", path, root: ROOT };
}

function treeActions(
  context: RendererPluginContext,
  overrides: Partial<FileEditorController> = {}
): RendererPluginAction[] {
  const documentsForPathMutation =
    overrides.documentsForPathMutation ?? vi.fn(async () => []);
  const moveDiskDocumentSource =
    overrides.moveDiskDocumentSource ?? vi.fn(async () => undefined);
  const markDocumentsDeletedOnDisk =
    overrides.markDocumentsDeletedOnDisk ?? vi.fn();
  const removeDocumentsAfterPathMutation =
    overrides.removeDocumentsAfterPathMutation ?? vi.fn();
  const revertDocumentsToSaved = overrides.revertDocumentsToSaved ?? vi.fn();
  const controller = {
    beginPathMutation: vi.fn(async (root: string, paths: readonly string[]) => {
      const documents = await documentsForPathMutation(root, paths);
      return {
        currentDocuments: () => documents,
        documents,
        release: vi.fn(),
      };
    }),
    confirmDocumentDurability: vi.fn(async () => true),
    createUntitledDocument:
      overrides.createUntitledDocument ??
      ((input: Parameters<FileEditorController["createUntitledDocument"]>[0]) =>
        createUntitledDocument(input)),
    documentsForPathMutation,
    moveDiskDocumentSource,
    movePath: vi.fn(async (root: string, oldPath: string, newPath: string) => {
      await context.files.move({ newPath, path: oldPath, root });
      await moveDiskDocumentSource(root, oldPath, newPath);
    }),
    preserveDocumentsAsUntitled: vi.fn(async () => []),
    markDocumentsDeletedOnDisk,
    removeDocumentsAfterPathMutation,
    removeDiskDocumentForPath: vi.fn(),
    revertDocumentsToSaved,
    getPanelSource: vi.fn(() => null),
    saveDocument: vi.fn(async () => "saved" as const),
    settleDocument: vi.fn(async (documentId: string) => ({
      documentId,
      outcome: "saved" as const,
    })),
    suspendDocumentEditing: vi.fn(() => () => undefined),
    ...overrides,
  } as unknown as FileEditorController;
  return createFilesTreeActions(context, controller);
}

function treeInvocation(
  metadata: FileEntry & { selectedPaths?: string[] }
): RendererPluginActionInvocation {
  return { metadata, surface: "files/tree-item" };
}

function editorInvocation(
  metadata: RendererPluginActionInvocation["metadata"]
): RendererPluginActionInvocation {
  return metadata === undefined
    ? { surface: "files/editor" }
    : { metadata, surface: "files/editor" };
}

function actionById(
  actions: readonly RendererPluginAction[],
  id: string
): RendererPluginAction {
  const action = actions.find((candidate) => candidate.id === id);
  expect(action, `expected action ${id} to be registered`).toBeDefined();
  return action as RendererPluginAction;
}

function makeContext() {
  const writeText = vi.fn<RendererPluginContext["files"]["writeText"]>(
    async (request) => ({
      path: request.path,
      root: request.root,
      mtimeMs: 1,
      written: true as const,
    })
  );
  const files = {
    exists: vi.fn<RendererPluginContext["files"]["exists"]>(
      async (request) => ({
        exists: false,
        path: request.path,
        root: request.root,
      })
    ),
    list: vi.fn<RendererPluginContext["files"]["list"]>(async () => []),
    mkdir: vi.fn<RendererPluginContext["files"]["mkdir"]>(async (request) => ({
      created: true,
      path: request.path,
      root: request.root,
    })),
    move: vi.fn<RendererPluginContext["files"]["move"]>(async (request) => ({
      moved: true,
      newPath: request.newPath,
      oldPath: request.path,
      root: request.root,
    })),
    readText: vi.fn<RendererPluginContext["files"]["readText"]>(async () => ""),
    trash: vi.fn<RendererPluginContext["files"]["trash"]>(async (request) => ({
      path: request.path,
      root: request.root,
      trashed: true,
    })),
    stat: vi.fn(async (request) => ({
      exists: true,
      isDirectory: false,
      mtimeMs: 1,
      path: request.path,
      root: request.root,
      size: 0,
    })),
    watch: vi.fn(() => () => undefined),
    writeDocument: vi.fn<RendererPluginContext["files"]["writeDocument"]>(
      async (request) => {
        await writeText({
          contents: request.contents,
          path: request.path,
          root: request.root,
        });
        return {
          canonicalPath: request.path,
          committed: true as const,
          durability: "confirmed" as const,
          kind: "written" as const,
          mode: 0o644,
          mtimeMs: 1,
          revision: "revision-created",
          size: request.contents.length,
        };
      }
    ),
    writeText,
  };
  const dialogs = {
    alert: vi.fn<RendererPluginContext["dialogs"]["alert"]>(
      async () => undefined
    ),
    confirm: vi.fn<RendererPluginContext["dialogs"]["confirm"]>(
      async () => true
    ),
    choice: vi.fn<RendererPluginContext["dialogs"]["choice"]>(
      async () => "confirm"
    ),
    prompt: vi.fn<RendererPluginContext["dialogs"]["prompt"]>(async () => null),
  };
  const notifications = {
    error: vi.fn<RendererPluginContext["notifications"]["error"]>(),
    info: vi.fn<RendererPluginContext["notifications"]["info"]>(),
    loading: vi.fn<RendererPluginContext["notifications"]["loading"]>(() => ({
      dismiss: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      update: vi.fn(),
    })),
    success: vi.fn<RendererPluginContext["notifications"]["success"]>(),
    system: vi.fn<RendererPluginContext["notifications"]["system"]>(
      async () => ({ shown: true })
    ),
  };
  const openInstance = vi.fn<RendererPluginContext["panels"]["openInstance"]>();
  const closeInstance = vi.fn<RendererPluginContext["panels"]["closeInstance"]>(
    () => true
  );
  const listInstances = vi.fn<RendererPluginContext["panels"]["listInstances"]>(
    () => []
  );
  const context = {
    configuration: {
      get: vi.fn(() => undefined),
    },
    dialogs,
    files,
    i18n: {
      commandDescription: vi.fn(() => undefined),
      commandTitle: vi.fn(
        (_commandId: string, fallback?: string) => fallback ?? ""
      ),
      language: vi.fn(() => "en"),
      t: vi.fn(
        (
          _key: string,
          _values?: Record<string, number | string>,
          fallback?: string
        ) => fallback ?? _key
      ),
    },
    notifications,
    panels: {
      closeInstance,
      getActiveContext: vi.fn(() => ({
        contextId: "c",
        cwd: ROOT,
        projectRootPath: ROOT,
        updatedAt: 1,
      })),
      getActiveInstanceId: vi.fn(() => null),
      listInstances,
      openInstance,
    },
  } as unknown as RendererPluginContext;

  return {
    closeInstance,
    context,
    dialogs,
    files,
    listInstances,
    notifications,
    openInstance,
  };
}

function installClipboard() {
  const writeText = vi.fn<(text: string) => Promise<void>>(
    async () => undefined
  );
  Object.defineProperty(globalThis.navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

afterEach(() => {
  clearFilesTreeStore();
  clearFileTreeSidebarCache();
  clearFilesDocumentStore();
  showFilesNamePromptMock.mockReset();
  if (ORIGINAL_CLIPBOARD_DESCRIPTOR) {
    Object.defineProperty(
      globalThis.navigator,
      "clipboard",
      ORIGINAL_CLIPBOARD_DESCRIPTOR
    );
  } else {
    Reflect.deleteProperty(globalThis.navigator, "clipboard");
  }
  vi.restoreAllMocks();
});

describe("file-tree-actions", () => {
  it("registers a non-empty command set for item and background menus", () => {
    const { context } = makeContext();
    const actions = treeActions(context);
    const itemActionIds = actions
      .filter((action) => action.surfaces?.includes("files/tree-item") === true)
      .map((action) => action.id);
    const backgroundActionIds = actions
      .filter(
        (action) => action.surfaces?.includes("files/tree-background") === true
      )
      .map((action) => action.id);

    expect(itemActionIds).toEqual(
      expect.arrayContaining([
        FILES_NEW_FILE_COMMAND_ID,
        FILES_NEW_FOLDER_COMMAND_ID,
        FILES_RENAME_COMMAND_ID,
        FILES_DELETE_COMMAND_ID,
        FILES_COPY_PATH_COMMAND_ID,
        FILES_COPY_RELATIVE_PATH_COMMAND_ID,
      ])
    );
    expect(backgroundActionIds).toEqual(
      expect.arrayContaining([
        FILES_NEW_FILE_COMMAND_ID,
        FILES_NEW_FOLDER_COMMAND_ID,
      ])
    );
  });

  it("falls back to the name prompt when inline create is unavailable and opens the new file", async () => {
    const { context, files, openInstance } = makeContext();
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "new.ts",
    });
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler(treeInvocation(directory("src")));

    expect(files.writeDocument).toHaveBeenCalledWith({
      contents: "",
      eol: "lf",
      expected: { kind: "absent" },
      format: { bom: false, encoding: "utf8" },
      path: "src/new.ts",
      root: ROOT,
    });
    expect(getFilesTreeSnapshot(ROOT).entriesByPath.get("src/new.ts")).toEqual(
      file("src/new.ts")
    );
    expect(openInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          pinned: true,
          source: { kind: "disk", path: "src/new.ts", root: ROOT },
        }),
      })
    );
  });

  it("creates a folder through the prompt fallback and marks it empty", async () => {
    const { context, files } = makeContext();
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "components",
    });
    const action = actionById(
      treeActions(context),
      FILES_NEW_FOLDER_COMMAND_ID
    );

    await action.handler(treeInvocation(directory("src")));

    expect(files.mkdir).toHaveBeenCalledWith({
      path: "src/components",
      root: ROOT,
    });
    expect(
      getFilesTreeSnapshot(ROOT).entriesByPath.get("src/components")
    ).toEqual(directory("src/components"));
    expect(
      getFilesTreeSnapshot(ROOT).directoryStatesByPath.get("src/components")
    ).toBe("empty");
  });

  it("does not patch the tree when file creation fails", async () => {
    const { context, dialogs, files } = makeContext();
    files.writeText.mockRejectedValueOnce(new Error("disk full"));
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "new.ts",
    });
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler(treeInvocation(directory("src")));

    expect(dialogs.alert).toHaveBeenCalledWith({
      body: "disk full",
      title: "Unable to create item",
    });
    expect(getFilesTreeSnapshot(ROOT).entriesByPath.has("src/new.ts")).toBe(
      false
    );
  });

  it("creates under project root from the tree-background surface", async () => {
    const { context, files, openInstance } = makeContext();
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "root.ts",
    });
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler({
      metadata: { root: ROOT, treeId: "group-1" },
      surface: "files/tree-background",
    });

    expect(files.writeDocument).toHaveBeenCalledWith({
      contents: "",
      eol: "lf",
      expected: { kind: "absent" },
      format: { bom: false, encoding: "utf8" },
      path: "root.ts",
      root: ROOT,
    });
    expect(openInstance).toHaveBeenCalled();
  });

  it("does not expose new-file / new-folder on the command palette", () => {
    const { context } = makeContext();
    const actions = treeActions(context);
    for (const id of [FILES_NEW_FILE_COMMAND_ID, FILES_NEW_FOLDER_COMMAND_ID]) {
      const action = actionById(actions, id);
      expect(action.surfaces ?? []).not.toContain("command-palette");
      expect(action.surfaces).toEqual(
        expect.arrayContaining(["files/tree-item", "files/tree-background"])
      );
    }
  });

  it("exposes new-file on the create-menu and keeps new-folder off it", () => {
    const { context } = makeContext();
    const actions = treeActions(context);
    const newFile = actionById(actions, FILES_NEW_FILE_COMMAND_ID);
    const newFolder = actionById(actions, FILES_NEW_FOLDER_COMMAND_ID);

    expect(newFile.surfaces).toEqual(
      expect.arrayContaining([
        "files/tree-item",
        "files/tree-background",
        "create-menu",
      ])
    );
    expect(newFolder.surfaces ?? []).not.toContain("create-menu");
    expect(newFile.title({ surface: "create-menu" })).toBe("New File");
    expect(newFile.title({ surface: "files/tree-item" })).toBe("New File...");
  });

  it("opens an untitled tab from create-menu even when the host omits surface", async () => {
    const { context, files, openInstance } = makeContext();
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler({
      sourcePanelContext: {
        contextId: "c",
        cwd: ROOT,
        projectRootPath: ROOT,
        updatedAt: 1,
      },
      sourcePanelGroupId: "group-1",
    });

    expect(showFilesNamePromptMock).not.toHaveBeenCalled();
    expect(files.writeDocument).not.toHaveBeenCalled();
    expect(openInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          source: expect.objectContaining({ kind: "untitled" }),
        }),
        targetGroupId: "group-1",
      })
    );
  });

  it("opens an untitled tab from the create-menu without writing disk", async () => {
    const { context, files, openInstance } = makeContext();
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler({
      sourcePanelContext: {
        contextId: "c",
        cwd: ROOT,
        projectRootPath: ROOT,
        updatedAt: 1,
      },
      sourcePanelGroupId: "group-1",
      surface: "create-menu",
    });

    expect(showFilesNamePromptMock).not.toHaveBeenCalled();
    expect(files.writeDocument).not.toHaveBeenCalled();
    expect(openInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        componentId: FILES_FILE_PANEL_ID,
        params: expect.objectContaining({
          pinned: true,
          dirty: true,
          source: expect.objectContaining({
            kind: "untitled",
            name: "Untitled-1",
          }),
        }),
        targetGroupId: "group-1",
        title: "Untitled-1",
      })
    );
  });

  it("opens an untitled tab from the create-menu without a project", async () => {
    const { context, files, openInstance } = makeContext();
    context.panels.getActiveContext = vi.fn(() => null);
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    expect(action.enabled?.({ surface: "create-menu" })).not.toBe(false);
    await action.handler({ surface: "create-menu" });

    expect(files.writeDocument).not.toHaveBeenCalled();
    expect(openInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({
          source: expect.objectContaining({ kind: "untitled" }),
        }),
      })
    );
  });

  it("uses the editor default line ending for create-menu untitled files", async () => {
    const { context, openInstance } = makeContext();
    vi.mocked(context.configuration.get).mockImplementation(((key: string) =>
      key === FILES_EDITOR_DEFAULT_EOL_SETTING_KEY
        ? "crlf"
        : undefined) as typeof context.configuration.get);
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler({ surface: "create-menu" });

    const source = (
      openInstance.mock.calls[0]?.[0] as {
        params?: { source?: { id?: string } };
      }
    )?.params?.source;
    expect(getDocument(source?.id ?? "")?.eol).toBe("crlf");
  });

  it("creates a nested path from the tree-background prompt without inline create", async () => {
    const { context, files } = makeContext();
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "a/b/nested.ts",
    });
    const action = actionById(treeActions(context), FILES_NEW_FILE_COMMAND_ID);

    await action.handler({
      metadata: { root: ROOT, treeId: "group-1" },
      surface: "files/tree-background",
    });

    expect(showFilesNamePromptMock).toHaveBeenCalled();
    expect(files.writeDocument).toHaveBeenCalledWith({
      contents: "",
      eol: "lf",
      expected: { kind: "absent" },
      format: { bom: false, encoding: "utf8" },
      path: "a/b/nested.ts",
      root: ROOT,
    });
    expect(
      getFilesTreeSnapshot(ROOT).entriesByPath.get("a/b/nested.ts")
    ).toEqual(file("a/b/nested.ts"));
    expect(getFilesTreeSnapshot(ROOT).entriesByPath.get("a")?.kind).toBe(
      "directory"
    );
  });

  it("renames through the file service and moves the existing tree entry on success", async () => {
    const { context, files } = makeContext();
    addFilesTreeEntry(ROOT, file("src/old.ts"));
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "new.ts",
    });
    const action = actionById(treeActions(context), FILES_RENAME_COMMAND_ID);

    await action.handler(treeInvocation(file("src/old.ts")));

    expect(files.move).toHaveBeenCalledWith({
      newPath: "src/new.ts",
      path: "src/old.ts",
      root: ROOT,
    });
    const snapshot = getFilesTreeSnapshot(ROOT);
    expect(snapshot.entriesByPath.has("src/old.ts")).toBe(false);
    expect(snapshot.entriesByPath.get("src/new.ts")).toEqual(
      file("src/new.ts")
    );
  });

  it("shows undo-move technical failures in one detailed alert", async () => {
    const { context, dialogs, files, notifications } = makeContext();
    addFilesTreeEntry(ROOT, file("src/old.ts"));
    showFilesNamePromptMock.mockResolvedValueOnce({
      cancelled: false,
      value: "new.ts",
    });
    files.move.mockResolvedValueOnce({
      moved: true,
      newPath: "src/new.ts",
      oldPath: "src/old.ts",
      root: ROOT,
    });
    files.move.mockRejectedValueOnce(new Error("undo permission denied"));
    const action = actionById(treeActions(context), FILES_RENAME_COMMAND_ID);
    await action.handler(treeInvocation(file("src/old.ts")));
    const undo = notifications.success.mock.calls[0]?.[1]?.action?.onClick;
    expect(undo).toBeTypeOf("function");

    undo?.();

    await vi.waitFor(() =>
      expect(dialogs.alert).toHaveBeenCalledWith({
        body: "undo permission denied",
        title: "Unable to rename",
      })
    );
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it("confirms delete with a destructive small dialog, trashes the file, and removes it from the tree", async () => {
    const { context, dialogs, files } = makeContext();
    addFilesTreeEntry(ROOT, file("src/delete-me.ts"));
    const action = actionById(treeActions(context), FILES_DELETE_COMMAND_ID);

    await action.handler(treeInvocation(file("src/delete-me.ts")));

    expect(dialogs.confirm).toHaveBeenCalledWith({
      body: "Delete delete-me.ts? You can restore it from Trash.",
      cancelLabel: "Cancel",
      confirmLabel: "Delete",
      intent: "destructive",
      title: "Delete",
    });
    expect(files.trash).toHaveBeenCalledWith({
      path: "src/delete-me.ts",
      root: ROOT,
    });
    expect(
      getFilesTreeSnapshot(ROOT).entriesByPath.has("src/delete-me.ts")
    ).toBe(false);
  });

  it("leaves the file untouched when delete confirmation is cancelled", async () => {
    const { context, dialogs, files } = makeContext();
    dialogs.confirm.mockResolvedValueOnce(false);
    addFilesTreeEntry(ROOT, file("src/keep.ts"));
    const action = actionById(treeActions(context), FILES_DELETE_COMMAND_ID);

    await action.handler(treeInvocation(file("src/keep.ts")));

    expect(files.trash).not.toHaveBeenCalled();
    expect(getFilesTreeSnapshot(ROOT).entriesByPath.get("src/keep.ts")).toEqual(
      file("src/keep.ts")
    );
  });

  it("collapses selected descendants when their parent directory is deleted", async () => {
    const { context, dialogs, files } = makeContext();
    addFilesTreeEntry(ROOT, directory("src"));
    addFilesTreeEntry(ROOT, file("src/child.ts"));
    const action = actionById(treeActions(context), FILES_DELETE_COMMAND_ID);

    await action.handler(
      treeInvocation({
        ...file("src/child.ts"),
        selectedPaths: ["src", "src/child.ts", "src"],
      })
    );

    expect(dialogs.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        body: "Delete src? You can restore it from Trash.",
      })
    );
    expect(files.trash).toHaveBeenCalledOnce();
    expect(files.trash).toHaveBeenCalledWith({ path: "src", root: ROOT });
    expect(getFilesTreeSnapshot(ROOT).entriesByPath.has("src/child.ts")).toBe(
      false
    );
  });

  it("does not trash a dirty open document when protection is cancelled", async () => {
    const { context, dialogs, files } = makeContext();
    dialogs.choice.mockResolvedValueOnce("cancel");
    addFilesTreeEntry(ROOT, file("src/dirty.ts"));
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [
          {
            dirty: true,
            durabilityUnknown: false,
            id: "dirty-document",
            needsSaveAs: false,
          },
        ]) as unknown as FileEditorController["documentsForPathMutation"],
      }),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/dirty.ts")));

    expect(files.trash).not.toHaveBeenCalled();
    expect(dialogs.choice).toHaveBeenCalledOnce();
  });

  it("saves protected documents before moving their path to Trash", async () => {
    const { context, files } = makeContext();
    addFilesTreeEntry(ROOT, file("src/dirty.ts"));
    const dirtyDocument = {
      dirty: true,
      durabilityUnknown: false,
      id: "dirty-document",
      needsSaveAs: false,
    };
    const settleDocument = vi.fn(async (documentId: string) => {
      dirtyDocument.dirty = false;
      return { documentId, outcome: "saved" as const };
    });
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [dirtyDocument]),
        settleDocument,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/dirty.ts")));

    expect(settleDocument).toHaveBeenCalledWith(
      "dirty-document",
      undefined,
      "failure"
    );
    expect(files.trash).toHaveBeenCalledWith({
      path: "src/dirty.ts",
      root: ROOT,
    });
  });

  it("preserves a dirty buffer as untitled before deleting its disk path", async () => {
    const { context, dialogs, files } = makeContext();
    dialogs.choice
      .mockResolvedValueOnce("alt")
      .mockResolvedValueOnce("confirm");
    const document = {
      dirty: true,
      durabilityUnknown: false,
      id: "dirty-document",
      needsSaveAs: false,
      source: { kind: "disk" as const, path: "src/dirty.ts", root: ROOT },
    };
    const preserveDocumentsAsUntitled = vi.fn(async () => {
      document.source = {
        id: "untitled-1",
        kind: "untitled",
        name: "Untitled-1.md",
      } as never;
      return [document];
    });
    const markDocumentsDeletedOnDisk = vi.fn();
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [document]),
        markDocumentsDeletedOnDisk,
        preserveDocumentsAsUntitled,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/dirty.ts")));

    expect(preserveDocumentsAsUntitled).toHaveBeenCalledWith([document]);
    expect(files.trash).toHaveBeenCalledWith({
      path: "src/dirty.ts",
      root: ROOT,
    });
    expect(
      preserveDocumentsAsUntitled.mock.invocationCallOrder[0]
    ).toBeLessThan(files.trash.mock.invocationCallOrder[0] ?? 0);
    expect(markDocumentsDeletedOnDisk).toHaveBeenCalledWith([]);
  });

  it("marks documents discovered by the live path guard after it was acquired", async () => {
    const { context } = makeContext();
    const discovered = {
      dirty: false,
      durabilityUnknown: false,
      id: "late-document",
      needsSaveAs: false,
      source: { kind: "disk" as const, path: "src/late.ts", root: ROOT },
    };
    const markDocumentsDeletedOnDisk = vi.fn();
    const action = actionById(
      treeActions(context, {
        beginPathMutation: vi.fn(async () => ({
          currentDocuments: () => [discovered],
          documents: [],
          release: vi.fn(),
        })),
        markDocumentsDeletedOnDisk,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/late.ts")));

    expect(markDocumentsDeletedOnDisk).toHaveBeenCalledWith([discovered]);
  });

  it("keeps the open tab and marks the document deleted on disk", async () => {
    const { closeInstance, context, listInstances } = makeContext();
    const openDocument = {
      dirty: false,
      durabilityUnknown: false,
      id: "open-document",
      needsSaveAs: false,
      source: { kind: "disk" as const, path: "src/open.ts", root: ROOT },
    };
    listInstances.mockReturnValue([
      {
        componentId: FILES_FILE_PANEL_ID,
        groupId: "group-1",
        id: "panel-open",
        params: {
          source: { kind: "disk", path: "src/open.ts", root: ROOT },
        },
        title: "open.ts",
      },
    ]);
    const markDocumentsDeletedOnDisk = vi.fn();
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [openDocument]),
        markDocumentsDeletedOnDisk,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/open.ts")));

    expect(closeInstance).not.toHaveBeenCalled();
    expect(markDocumentsDeletedOnDisk).toHaveBeenCalledWith([openDocument]);
  });

  it("reverts unsaved edits then marks the document deleted when discarding", async () => {
    const { closeInstance, context, dialogs } = makeContext();
    dialogs.choice.mockResolvedValueOnce("alt").mockResolvedValueOnce("alt");
    const document = {
      dirty: true,
      durabilityUnknown: false,
      id: "dirty-document",
      needsSaveAs: false,
      source: { kind: "disk" as const, path: "src/dirty.ts", root: ROOT },
    };
    const markDocumentsDeletedOnDisk = vi.fn();
    const revertDocumentsToSaved = vi.fn();
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [document]),
        markDocumentsDeletedOnDisk,
        revertDocumentsToSaved,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/dirty.ts")));

    expect(revertDocumentsToSaved).toHaveBeenCalledWith([document]);
    expect(markDocumentsDeletedOnDisk).toHaveBeenCalledWith([document]);
    expect(closeInstance).not.toHaveBeenCalled();
    expect(revertDocumentsToSaved.mock.invocationCallOrder[0]).toBeLessThan(
      markDocumentsDeletedOnDisk.mock.invocationCallOrder[0] ?? 0
    );
  });

  it("keeps the tab when unsaved content was preserved as untitled", async () => {
    const { closeInstance, context, dialogs, listInstances } = makeContext();
    dialogs.choice
      .mockResolvedValueOnce("alt")
      .mockResolvedValueOnce("confirm");
    const document = {
      dirty: true,
      durabilityUnknown: false,
      id: "dirty-document",
      needsSaveAs: false,
      source: { kind: "disk" as const, path: "src/dirty.ts", root: ROOT },
    };
    const openInstance: {
      componentId: string;
      groupId: string;
      id: string;
      params: { source: Record<string, string> };
      title: string;
    } = {
      componentId: FILES_FILE_PANEL_ID,
      groupId: "group-1",
      id: "panel-dirty",
      params: {
        source: { kind: "disk", path: "src/dirty.ts", root: ROOT },
      },
      title: "dirty.ts",
    };
    listInstances.mockReturnValue([openInstance]);
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => [document]),
        preserveDocumentsAsUntitled: vi.fn(async () => {
          document.source = {
            id: "untitled-1",
            kind: "untitled",
            language: "typescript",
            name: "Untitled-1",
          } as never;
          openInstance.params = {
            source: {
              id: "untitled-1",
              kind: "untitled",
              name: "Untitled-1",
            },
          };
          openInstance.title = "Untitled-1";
          return [document];
        }),
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );

    await action.handler(treeInvocation(file("src/dirty.ts")));

    expect(closeInstance).not.toHaveBeenCalled();
  });

  it("publishes multi-delete once and discards edits only under successfully trashed paths", async () => {
    const { context, dialogs, files } = makeContext();
    const paths = ["src/drop", "src/keep.ts", "src/last.ts"];
    const documents = ["src/drop/a.ts", "src/keep.ts", "src/last.ts"].map(
      (path) => ({
        dirty: true,
        id: path,
        source: { kind: "disk" as const, path, root: ROOT },
      })
    );
    addFilesTreeEntry(ROOT, directory("src/drop"));
    for (const document of documents) {
      addFilesTreeEntry(ROOT, file(document.source.path));
    }
    const seen: string[][] = [];
    subscribeFilesTreeSession(ROOT, () =>
      seen.push([...getFilesTreeSnapshot(ROOT).entriesByPath.keys()])
    );
    dialogs.choice.mockResolvedValueOnce("alt").mockResolvedValueOnce("alt");
    files.trash.mockImplementation(async ({ path, root }) => {
      if (path === "src/keep.ts") {
        throw new Error("denied");
      }
      return { path, root, trashed: true };
    });
    const revertDocumentsToSaved = vi.fn();
    const markDocumentsDeletedOnDisk = vi.fn();
    const action = actionById(
      treeActions(context, {
        documentsForPathMutation: vi.fn(async () => documents),
        markDocumentsDeletedOnDisk,
        revertDocumentsToSaved,
      } as unknown as Partial<FileEditorController>),
      FILES_DELETE_COMMAND_ID
    );
    await action.handler(
      treeInvocation({ ...directory("src/drop"), selectedPaths: paths })
    );
    expect(seen).toEqual([["src/keep.ts"]]);
    expect(revertDocumentsToSaved.mock.calls.flat(2)).toEqual([
      documents[0],
      documents[2],
    ]);
    expect(markDocumentsDeletedOnDisk.mock.calls.flat(2)).toEqual([
      documents[0],
      documents[2],
    ]);
    expect(dialogs.alert).toHaveBeenCalledExactlyOnceWith({
      body: "src/keep.ts: denied",
      title: "Unable to delete",
    });
  });

  it("reports multi-path trash failures once with per-path details", async () => {
    const { context, dialogs, files } = makeContext();
    files.trash.mockRejectedValueOnce(new Error("first denied"));
    files.trash.mockRejectedValueOnce(new Error("second denied"));
    const action = actionById(treeActions(context), FILES_DELETE_COMMAND_ID);

    await action.handler(
      treeInvocation({
        ...file("src/a.ts"),
        selectedPaths: ["src/a.ts", "src/b.ts"],
      })
    );

    expect(dialogs.alert).toHaveBeenCalledOnce();
    expect(dialogs.alert).toHaveBeenCalledWith({
      body: "src/a.ts: first denied\nsrc/b.ts: second denied",
      title: "Unable to delete",
    });
  });

  it("copies absolute and relative tree paths to the clipboard", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    const actions = treeActions(context);

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler(
      treeInvocation(file("src/index.ts"))
    );
    await actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID).handler(
      treeInvocation(file("src/index.ts"))
    );

    expect(writeClipboardText).toHaveBeenNthCalledWith(1, "/repo/src/index.ts");
    expect(writeClipboardText).toHaveBeenNthCalledWith(2, "src/index.ts");
  });

  it("exposes copy path actions on files/breadcrumb and copies disk paths", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    const actions = treeActions(context);
    const absolute = actionById(actions, FILES_COPY_PATH_COMMAND_ID);
    const relative = actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID);

    expect(absolute.surfaces).toContain("files/breadcrumb");
    expect(relative.surfaces).toContain("files/breadcrumb");
    expect(absolute.surfaces).toContain("command-palette");
    expect(relative.surfaces).toContain("command-palette");
    expect(absolute.surfaces).not.toContain("files/editor");
    expect(relative.surfaces).not.toContain("files/editor");
    expect(absolute.surfaces).not.toContain("files/canvas-preview");
    expect(relative.surfaces).not.toContain("files/canvas-preview");

    await absolute.handler({
      metadata: {
        path: "scripts/bootstrap.sh",
        projectRoot: ROOT,
        root: ROOT,
      },
      surface: "files/breadcrumb",
    });
    await relative.handler({
      metadata: {
        path: "scripts/bootstrap.sh",
        projectRoot: ROOT,
        root: ROOT,
      },
      surface: "files/breadcrumb",
    });

    expect(writeClipboardText).toHaveBeenNthCalledWith(
      1,
      "/repo/scripts/bootstrap.sh"
    );
    expect(writeClipboardText).toHaveBeenNthCalledWith(
      2,
      "scripts/bootstrap.sh"
    );
  });

  it("copies canvas preview paths and reveals the file", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    const actions = treeActions(context);
    const reveal = actionById(actions, FILES_REVEAL_COMMAND_ID);

    expect(reveal.surfaces).toContain("files/canvas-preview");
    expect(
      actionById(actions, FILES_COPY_PATH_COMMAND_ID).surfaces
    ).not.toContain("files/canvas-preview");
    expect(
      actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID).surfaces
    ).not.toContain("files/canvas-preview");
    expect(
      actionById(actions, FILES_COPY_PATH_WITH_RANGE_COMMAND_ID).surfaces
    ).not.toContain("files/canvas-preview");
    expect(
      actionById(actions, FILES_COPY_PATH_WITH_RANGE_COMMAND_ID).surfaces
    ).toContain("command-palette");

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler({
      metadata: {
        path: ".pier/canvases/smoke/hello.canvas.tsx",
        projectRoot: ROOT,
        root: ROOT,
      },
      surface: "files/breadcrumb",
    });
    await actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID).handler({
      metadata: {
        path: ".pier/canvases/smoke/hello.canvas.tsx",
        projectRoot: ROOT,
        root: ROOT,
      },
      surface: "files/breadcrumb",
    });

    expect(writeClipboardText).toHaveBeenNthCalledWith(
      1,
      "/repo/.pier/canvases/smoke/hello.canvas.tsx"
    );
    expect(writeClipboardText).toHaveBeenNthCalledWith(
      2,
      ".pier/canvases/smoke/hello.canvas.tsx"
    );
  });

  it("copies editor paths with a project-relative line range", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    const action = actionById(
      treeActions(context),
      FILES_COPY_PATH_WITH_RANGE_COMMAND_ID
    );

    await action.handler(
      editorInvocation({
        path: "src/index.ts",
        projectRoot: "/repo",
        root: "/repo/packages/app",
        selectionEndLine: 58,
        selectionStartLine: 42,
      })
    );

    expect(writeClipboardText).toHaveBeenCalledWith(
      "packages/app/src/index.ts:42-58"
    );
  });

  it("copies the active editor path when invoked without menu metadata", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    vi.mocked(context.panels.getActiveInstanceId).mockReturnValue("panel-1");
    const actions = treeActions(context, {
      getPanelSource: vi.fn(() => ({
        kind: "disk" as const,
        path: "src/index.ts",
        root: "/repo/packages/app",
      })),
    });

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler();
    await actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID).handler();

    expect(writeClipboardText).toHaveBeenNthCalledWith(
      1,
      "/repo/packages/app/src/index.ts"
    );
    expect(writeClipboardText).toHaveBeenNthCalledWith(
      2,
      "packages/app/src/index.ts"
    );
  });

  it("prefers the active editor over tree selection when copying without menu metadata", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    vi.mocked(context.panels.getActiveInstanceId).mockReturnValue("panel-1");
    registerFilesTreeInstance("panel-1", {
      collapseAll: () => undefined,
      expandKnownDirectories: () => undefined,
      getApi: () => null,
      getSelectedPaths: () => ["src/tree.ts"],
      openSearch: () => undefined,
      root: ROOT,
      toggleSearch: () => undefined,
    });
    const actions = treeActions(context, {
      getPanelSource: vi.fn(() => ({
        kind: "disk" as const,
        path: "src/editor.ts",
        root: ROOT,
      })),
    });

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler();

    expect(writeClipboardText).toHaveBeenCalledWith("/repo/src/editor.ts");
  });

  it("copies the tree selection when there is no open disk file", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    registerFilesTreeInstance("tree-1", {
      collapseAll: () => undefined,
      expandKnownDirectories: () => undefined,
      getApi: () => null,
      getSelectedPaths: () => ["src/a.ts", "src/b.ts"],
      openSearch: () => undefined,
      projectRoot: ROOT,
      root: ROOT,
      toggleSearch: () => undefined,
    });
    const actions = treeActions(context);

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler();
    await actionById(actions, FILES_COPY_RELATIVE_PATH_COMMAND_ID).handler();

    expect(writeClipboardText).toHaveBeenNthCalledWith(
      1,
      "/repo/src/a.ts\n/repo/src/b.ts"
    );
    expect(writeClipboardText).toHaveBeenNthCalledWith(2, "src/a.ts\nsrc/b.ts");
  });

  it("copies the active editor path and selection when invoked without menu metadata", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    vi.mocked(context.panels.getActiveInstanceId).mockReturnValue("panel-1");
    const action = actionById(
      treeActions(context, {
        currentSelectionLinesForSession: vi.fn(() => ({
          endLine: 58,
          startLine: 42,
        })),
        getPanelSource: vi.fn(() => ({
          kind: "disk" as const,
          path: "src/index.ts",
          root: "/repo/packages/app",
        })),
      }),
      FILES_COPY_PATH_WITH_RANGE_COMMAND_ID
    );

    await action.handler();

    expect(writeClipboardText).toHaveBeenCalledWith(
      "packages/app/src/index.ts:42-58"
    );
  });

  it("does not copy a path when the active editor is untitled", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    vi.mocked(context.panels.getActiveInstanceId).mockReturnValue("panel-1");
    const action = actionById(
      treeActions(context, {
        currentSelectionLinesForSession: vi.fn(() => ({
          endLine: 3,
          startLine: 1,
        })),
        getPanelSource: vi.fn(() => ({
          id: "untitled-1",
          kind: "untitled" as const,
          name: "Untitled-1",
        })),
      }),
      FILES_COPY_PATH_WITH_RANGE_COMMAND_ID
    );

    await action.handler();

    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(context.notifications.success).not.toHaveBeenCalled();
    expect(context.notifications.info).toHaveBeenCalledWith(
      "Open or select a file first."
    );
  });

  it("copies from sourcePanelId when the shortcut has no menu metadata", async () => {
    const { context } = makeContext();
    const writeClipboardText = installClipboard();
    vi.mocked(context.panels.getActiveInstanceId).mockReturnValue(null);
    const actions = treeActions(context, {
      getPanelSource: vi.fn((panelId: string) =>
        panelId === "panel-from-scope"
          ? {
              kind: "disk" as const,
              path: "src/from-scope.ts",
              root: ROOT,
            }
          : null
      ),
    });

    await actionById(actions, FILES_COPY_PATH_COMMAND_ID).handler({
      sourcePanelId: "panel-from-scope",
    });

    expect(writeClipboardText).toHaveBeenCalledWith("/repo/src/from-scope.ts");
  });

  it("does not expose a manual tree refresh action", () => {
    const { context } = makeContext();

    expect(treeActions(context).map((action) => action.id)).not.toContain(
      "pier.files.treeRefresh"
    );
  });
});
