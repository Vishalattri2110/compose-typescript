/** What the build says about the files for the browser, see plugins/playground-files.ts. */
export interface FrameworkFiles {
  /** Names that a program can import, by the module they are in. */
  modules: Record<string, string[]>;
  /** The file of each of those modules, and of "#start", which runs a program. */
  fileOf: Record<string, string>;
  /** Files that a file needs, itself not among them. */
  needs: Record<string, string[]>;
}
