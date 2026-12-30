/** Files of an app that the examples in the guides of skills/convert-* take for granted. */
declare module "*/data/recipes.ts" {
  import type { Block } from "*/components/article.ts";
  interface Recipe { id: string; title: string; tags: string[]; blocks: Block[] }
  export const listRecipes: () => Recipe[];
  export const findRecipe: (id: string) => Recipe | null;
}
declare module "*/components/article.ts" {
  export interface Block { kind: "text" | "heading"; text: string }
  export const Article: (blocks: readonly Block[]) => void;
}
