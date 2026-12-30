import { createApp } from "compose-typescript";
import { askMenu } from "./db/menu.ts";

const options = {
  pages: import.meta.glob("./pages/**/*.ts"),
  loadLayout: async () => ({ menu: await askMenu("LEAK-layout") }),
  layout: (page: () => void) => page(),
};

export default createApp<{ menu: string }>(options);
