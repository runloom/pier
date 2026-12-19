import type {
  RendererPluginAction,
  RendererPluginContext,
} from "@plugins/api/renderer.ts";
import { FILES_DELETE_COMMAND_ID } from "../../manifest.ts";
import { isSamePathOrDescendant } from "../document/paths.ts";
import type { FilesDocument } from "../document/types.ts";
import type { FileEditorController } from "../editor/controller.ts";
import type { FilesTranslate } from "../i18n.ts";
import {
  basename,
  filesTreeSelectionCount,
  parseTreeMetadata,
  pluginAction,
} from "./action-utils.ts";
import { removeFilesTreeEntries } from "./store.ts";
import { hasAncestorInSet } from "./store-ops.ts";

function diskDocumentsUnderPath(
  documents: readonly FilesDocument[],
  root: string,
  path: string
): FilesDocument[] {
  return documents.filter(
    (document) =>
      document.source.kind === "disk" &&
      document.source.root === root &&
      isSamePathOrDescendant(document.source.path, path)
  );
}

function collapseDeletionPaths(paths: readonly string[]): string[] {
  const unique = new Set(paths);
  return [...unique].filter((path) => !hasAncestorInSet(path, unique));
}

async function protectOpenDocumentsBeforeTrash(input: {
  context: RendererPluginContext;
  controller: FileEditorController;
  currentDocuments: () => FilesDocument[];
  t: FilesTranslate;
}): Promise<"cancel" | "discard" | "untitled" | "protected"> {
  const { context, controller, currentDocuments, t } = input;
  const protectedDocuments = currentDocuments().filter(
    (document) =>
      document.dirty || document.durabilityUnknown || document.needsSaveAs
  );
  if (protectedDocuments.length === 0) {
    return "protected";
  }
  const choice = await context.dialogs.choice({
    altLabel: t("filePanel.tree.delete.otherOptions", "Other options"),
    body: t(
      "filePanel.tree.delete.protectedBody",
      "Open files under this path have unsaved changes. Save them before deleting? Deleted items can be restored from Trash."
    ),
    cancelLabel: t("filePanel.tree.delete.cancelLabel", "Cancel"),
    confirmLabel: t("filePanel.tree.delete.saveAndTrash", "Save and Delete"),
    intent: "default",
    title: t("filePanel.tree.delete.protectedTitle", "Unsaved changes"),
  });
  if (choice === "cancel") {
    return "cancel";
  }
  if (choice === "confirm") {
    for (const document of protectedDocuments) {
      const result = await controller.settleDocument(
        document.id,
        undefined,
        "failure"
      );
      if (result.outcome !== "saved") {
        return "cancel";
      }
    }
    const stillProtected = currentDocuments().some(
      (document) =>
        document.dirty || document.durabilityUnknown || document.needsSaveAs
    );
    return stillProtected ? "cancel" : "protected";
  }

  const fallback = await context.dialogs.choice({
    altLabel: t(
      "filePanel.tree.delete.discardAndTrash",
      "Discard Changes and Delete"
    ),
    body: t(
      "filePanel.tree.delete.preserveBody",
      "Keep unsaved content as temporary drafts, or discard the changes. Deleted items can be restored from Trash."
    ),
    cancelLabel: t("filePanel.tree.delete.cancelLabel", "Cancel"),
    confirmLabel: t("filePanel.tree.delete.keepUntitled", "Keep as Untitled"),
    intent: "destructive",
    title: t("filePanel.tree.delete.otherOptions", "Other options"),
  });
  if (fallback === "cancel") {
    return "cancel";
  }
  if (fallback !== "confirm") {
    return "discard";
  }
  await controller.preserveDocumentsAsUntitled(protectedDocuments);
  return "untitled";
}

export function createDeleteAction(
  context: RendererPluginContext,
  t: FilesTranslate,
  controller: FileEditorController
): RendererPluginAction {
  return pluginAction({
    id: FILES_DELETE_COMMAND_ID,
    category: "file",
    metadata: { group: "7_danger", sortOrder: 1 },
    surfaces: ["files/tree-item"],
    title: (invocation) => {
      const count = filesTreeSelectionCount(invocation);
      if (count > 1) {
        return t("filePanel.tree.action.deleteN", "Delete ({{count}})", {
          count,
        });
      }
      return t("filePanel.tree.action.delete", "Delete");
    },
    handler: async (invocation) => {
      const target = parseTreeMetadata(invocation);
      if (!target) {
        return;
      }
      const paths = collapseDeletionPaths(
        target.selectedPaths?.includes(target.path)
          ? target.selectedPaths
          : [target.path]
      );
      const displayName =
        paths.length === 1
          ? basename(paths[0] ?? target.path)
          : t("filePanel.tree.delete.multi", `${paths.length} items`, {
              count: paths.length,
            });
      const pathGuard = await controller.beginPathMutation(target.root, paths);
      const affectedDocuments = pathGuard.documents;
      const hadProtectedDocuments = affectedDocuments.some(
        (document) =>
          document.dirty || document.durabilityUnknown || document.needsSaveAs
      );
      try {
        let protection: "cancel" | "discard" | "untitled" | "protected" =
          "protected";
        try {
          protection = await protectOpenDocumentsBeforeTrash({
            context,
            controller,
            currentDocuments: pathGuard.currentDocuments,
            t,
          });
          if (protection === "cancel") {
            return;
          }
          if (!hadProtectedDocuments) {
            const confirmed = await context.dialogs.confirm({
              body: t(
                "filePanel.tree.delete.body",
                `Delete ${displayName}? You can restore it from Trash.`,
                { name: displayName }
              ),
              cancelLabel: t("filePanel.tree.delete.cancelLabel", "Cancel"),
              confirmLabel: t("filePanel.tree.delete.confirmLabel", "Delete"),
              intent: "destructive",
              title: t("filePanel.tree.delete.title", "Delete"),
            });
            if (!confirmed) {
              return;
            }
          }
        } catch (error) {
          await context.dialogs.alert({
            body: error instanceof Error ? error.message : String(error),
            title: t(
              "filePanel.tree.delete.protectionFailed",
              "Unable to protect open files"
            ),
          });
          return;
        }
        const failures: Array<{ error: unknown; path: string }> = [];
        const trashed = new Set<string>();
        for (const path of paths) {
          try {
            await context.files.trash({ path, root: target.root });
            trashed.add(path);
            const affected = diskDocumentsUnderPath(
              pathGuard.currentDocuments(),
              target.root,
              path
            );
            if (protection === "discard") {
              controller.revertDocumentsToSaved(affected);
            }
            controller.markDocumentsDeletedOnDisk(affected);
          } catch (error) {
            failures.push({ error, path });
          }
        }
        if (trashed.size > 0) {
          removeFilesTreeEntries(target.root, trashed);
        }
        if (failures.length > 0) {
          await context.dialogs.alert({
            body: failures
              .map(
                ({ error, path }) =>
                  `${path}: ${error instanceof Error ? error.message : String(error)}`
              )
              .join("\n"),
            title: t("filePanel.tree.deleteFailed", "Unable to delete"),
          });
        }
      } finally {
        pathGuard.release();
      }
    },
  });
}
