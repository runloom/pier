import type { FileDocumentReadResult } from "@shared/contracts/file.ts";
import { protectsLocalBufferFromDisk } from "./disk-protection.ts";
import type { FilesDocument } from "./types.ts";

export const DISK_SAVE_CAPABILITIES = ["save", "saveAs"] as const;

function unsupportedReadOnlyReason(
  result: Exclude<
    FileDocumentReadResult,
    {
      kind: "image" | "text" | "document" | "document-unsupported";
    }
  >
): NonNullable<FilesDocument["readOnlyReason"]> {
  if (result.kind === "binary") {
    return "binary";
  }
  if (result.kind === "unsupported-encoding") {
    return "unknown-encoding";
  }
  return result.kind === "too-large" ? "too-large" : "unsupported-file";
}
export function createdEmptyEolAfterRead(
  document: FilesDocument,
  result: FileDocumentReadResult
): FilesDocument["createdEmptyEol"] {
  return document.createdEmptyEol !== null &&
    result.kind === "text" &&
    document.currentContents === "" &&
    document.savedContents === "" &&
    result.contents === "" &&
    result.revision === document.revision
    ? document.createdEmptyEol
    : null;
}

/** Publish the conflicting version and its comparison text in one store update. */
function withReadConflict(
  document: FilesDocument,
  result: FileDocumentReadResult
): FilesDocument {
  const revision = "revision" in result ? result.revision : null;
  const mtimeMs = "mtimeMs" in result ? result.mtimeMs : null;
  const size = "size" in result ? result.size : null;
  const previous = document.conflictDiskVersion;
  const sameVersion =
    revision !== null &&
    previous?.revision === revision &&
    previous.size === size;
  if (
    sameVersion &&
    previous.mtimeMs === mtimeMs &&
    document.loadState === "loaded"
  ) {
    return document;
  }

  const diskContents = result.kind === "text" ? result.contents : null;
  const conflict = {
    ...document,
    canonicalPath:
      result.kind === "text" ? result.canonicalPath : document.canonicalPath,
    conflictDiskContents: sameVersion
      ? document.conflictDiskContents
      : diskContents,
    conflictDiskVersion: { mtimeMs, revision, size },
    createdEmptyEol: null,
    deletedOnDisk: false,
    diskConflict: !sameVersion || document.diskConflict,
    error: null,
    hasBackingStore: true,
    loadState: "loaded" as const,
    mode: result.kind === "text" ? result.mode : document.mode,
    size: document.size ?? size,
  };
  // Keep the open editor's save capabilities. An initial draft read still
  // needs to establish metadata and classify non-text targets as read-only.
  if (document.loadState === "loaded" || result.kind === "text") {
    return conflict;
  }
  return {
    ...conflict,
    capabilities: [],
    mime: "mime" in result ? result.mime : null,
    preview: null,
    readOnly: true,
    readOnlyReason:
      result.kind === "image" ||
      result.kind === "document" ||
      result.kind === "document-unsupported"
        ? "binary"
        : unsupportedReadOnlyReason(result),
    size: size ?? document.size,
  };
}

export function withDocumentReadResult(
  document: FilesDocument,
  result: FileDocumentReadResult
): FilesDocument {
  const protectedFromDiskReplacement = protectsLocalBufferFromDisk(document);
  if (protectedFromDiskReplacement) {
    if (result.kind !== "text" || document.revision !== result.revision) {
      return withReadConflict(document, result);
    }
    if (document.loadState === "loaded") {
      // A touch or a return to the saved revision ends any observed divergence.
      if (
        !document.conflictDiskVersion &&
        document.baseMtimeMs === result.mtimeMs &&
        document.size === result.size
      ) {
        return document;
      }
      return {
        ...document,
        baseMtimeMs: result.mtimeMs,
        conflictDiskContents: null,
        conflictDiskVersion: null,
        diskConflict: false,
        size: result.size,
      };
    }
  }
  const createdEmptyEol = createdEmptyEolAfterRead(document, result);
  if (result.kind === "document") {
    return {
      ...document,
      baseMtimeMs: result.mtimeMs,
      capabilities: [],
      canonicalPath: result.canonicalPath,
      conflictDiskContents: null,
      conflictDiskVersion: null,
      currentContents: "",
      createdEmptyEol,
      deletedOnDisk: false,
      dirty: false,
      diskConflict: false,
      eol: null,
      error: null,
      format: null,
      hasBackingStore: true,
      loadState: "loaded",
      mode: null,
      mime: result.mime,
      preview: {
        format: result.format,
        kind: "document",
        mime: result.mime,
        revision: result.revision,
      },
      readOnly: true,
      readOnlyReason: null,
      revision: result.revision,
      savedContents: "",
      savedEol: null,
      savedFormat: null,
      size: result.size,
    };
  }
  if (result.kind === "document-unsupported") {
    return {
      ...document,
      baseMtimeMs: null,
      capabilities: [],
      canonicalPath: result.canonicalPath,
      conflictDiskContents: null,
      conflictDiskVersion: null,
      currentContents: "",
      createdEmptyEol,
      deletedOnDisk: false,
      dirty: false,
      diskConflict: false,
      eol: null,
      error: null,
      format: null,
      hasBackingStore: true,
      loadState: "loaded",
      mode: null,
      mime: result.mime,
      preview: {
        format: result.format,
        kind: "document-unsupported",
        reason: result.reason,
      },
      readOnly: true,
      readOnlyReason: null,
      revision: null,
      savedContents: "",
      savedEol: null,
      savedFormat: null,
      size: result.size,
    };
  }
  if (result.kind === "image") {
    return {
      ...document,
      baseMtimeMs: result.mtimeMs,
      capabilities: [],
      canonicalPath: result.canonicalPath,
      conflictDiskContents: null,
      conflictDiskVersion: null,
      currentContents: "",
      createdEmptyEol,
      deletedOnDisk: false,
      dirty: false,
      diskConflict: false,
      eol: null,
      error: null,
      format: null,
      hasBackingStore: true,
      loadState: "loaded",
      mode: null,
      mime: result.mime,
      preview: {
        kind: "image",
        mime: result.mime,
        revision: result.revision,
      },
      readOnly: true,
      readOnlyReason: null,
      revision: result.revision,
      savedContents: "",
      savedEol: null,
      savedFormat: null,
      size: result.size,
    };
  }
  if (result.kind !== "text") {
    const readOnlyReason = unsupportedReadOnlyReason(result);
    return {
      ...document,
      baseMtimeMs: "mtimeMs" in result ? result.mtimeMs : null,
      capabilities: [],
      canonicalPath: null,
      conflictDiskContents: null,
      conflictDiskVersion: null,
      createdEmptyEol,
      currentContents: "",
      deletedOnDisk: false,
      dirty: false,
      diskConflict: false,
      eol: null,
      error: null,
      format: null,
      hasBackingStore: true,
      loadState: "loaded",
      mode: null,
      mime: result.kind === "binary" ? result.mime : null,
      preview: null,
      readOnly: true,
      readOnlyReason,
      revision: "revision" in result ? result.revision : null,
      savedContents: "",
      savedEol: null,
      savedFormat: null,
      size: "size" in result ? result.size : null,
    };
  }
  let readOnlyReason: FilesDocument["readOnlyReason"] = null;
  if (!result.writable) {
    readOnlyReason = "not-writable";
  } else if (result.eol === "mixed") {
    readOnlyReason = "mixed-eol";
  }
  const adoptedEol = createdEmptyEol ?? result.eol;
  const metadata = {
    baseMtimeMs: result.mtimeMs,
    capabilities: readOnlyReason ? [] : DISK_SAVE_CAPABILITIES,
    createdEmptyEol,
    canonicalPath: result.canonicalPath,
    deletedOnDisk: false,
    error: null,
    hasBackingStore: true,
    loadState: "loaded" as const,
    mode: result.mode,
    mime: null,
    preview: null,
    readOnly: readOnlyReason !== null,
    readOnlyReason,
    revision: result.revision,
    size: result.size,
  };
  if (protectedFromDiskReplacement) {
    return { ...document, ...metadata };
  }
  return {
    ...document,
    ...metadata,
    conflictDiskContents: null,
    conflictDiskVersion: null,
    currentContents: result.contents,
    dirty: false,
    diskConflict: false,
    eol: adoptedEol,
    format: result.format,
    savedContents: result.contents,
    savedEol: adoptedEol,
    savedFormat: result.format,
  };
}
