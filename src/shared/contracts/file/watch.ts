export type FileWatchChangeKind = "changed" | "created" | "deleted";

export interface FileWatchChange {
  kind: FileWatchChangeKind;
  /** root-relative posix path */
  path: string;
}

export interface FileWatchCoverage {
  /** Additional path segments excluded for every subscriber to this root. */
  excludes: readonly string[];
}

export interface FileWatchEvent {
  changes: readonly FileWatchChange[];
  /** Empty batches announce recursive coverage. null means polling only. */
  coverage?: FileWatchCoverage | null;
  root: string;
}

const NOISE_SEGMENTS: Record<string, true> = {
  ".git": true,
  node_modules: true,
  ".DS_Store": true,
  dist: true,
  "dist-electron": true,
  ".next": true,
  coverage: true,
};

/** Match whole segments of a root-relative POSIX path, including the leaf. */
export function isFileWatchPathExcluded(
  path: string,
  extraExcludes: ReadonlySet<string>
): boolean {
  return path
    .split("/")
    .some(
      (segment) =>
        Object.hasOwn(NOISE_SEGMENTS, segment) || extraExcludes.has(segment)
    );
}
