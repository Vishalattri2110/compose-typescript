import { publicUrl } from "compose-typescript";
import type { FrameworkFiles } from "./files.ts";
import type { Start } from "./messages.ts";

const FOLDER = "/playground/files/";
const START = "#start";
const codeOf = new Map<string, Promise<string>>();

const load = (file: string): Promise<string> => {
  let code = codeOf.get(file);
  if (!code) {
    code = fetch(publicUrl(FOLDER + file)).then((response) => {
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      return response.text();
    });
    codeOf.set(file, code);
    // The next try asks again.
    code.catch(() => codeOf.delete(file));
  }
  return code;
};

/** All files that these modules need. They are downloaded once and given to every new frame, which could not keep them. */
export const loadFiles = async ({ fileOf, needs }: FrameworkFiles, modules: readonly string[]): Promise<Start["files"]> => {
  const names = new Map<string, string[]>();
  const add = (file: string) => {
    if (names.has(file)) return;
    // Files find each other by this name, see plugins/playground-files.ts.
    names.set(file, [`#${file}`]);
    needs[file].forEach(add);
  };
  for (const module of [START, ...modules]) {
    add(fileOf[module]);
    names.get(fileOf[module])!.push(module);
  }
  return Promise.all([...names].map(async ([file, own]): Promise<Start["files"][number]> => [own, await load(file)]));
};
