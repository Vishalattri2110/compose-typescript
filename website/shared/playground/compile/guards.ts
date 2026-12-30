import type { SyntaxNode } from "./syntax.ts";

/** Puts a piece of code before or after a place. It may not have a line break. */
export interface Insert {
  before(at: number, text: string): void;
  after(at: number, text: string): void;
}

/** What the frame calls it, see frame/guard.ts. */
export const GUARD = "$guard";
const CALL = `${GUARD}()`;
const LOOP = /^(?:For|ForIn|ForOf|While|DoWhile)Statement$/;

/**
 * Calls the guard in every loop and at the start of every function. A program that never ends would otherwise hold up the page
 * too, in browsers that run both in one process. The guard throws, so a `catch` around a loop has one as well.
 */
export const addGuards = (node: SyntaxNode, insert: Insert): void => {
  const inBlock = (block: SyntaxNode) => insert.before(block.start + 1, `${CALL};`);
  if (LOOP.test(node.type)) {
    if (node.body.type === "BlockStatement") inBlock(node.body);
    else {
      insert.before(node.body.start, `{${CALL};`);
      insert.after(node.body.end, "}");
    }
  } else if (node.type === "ArrowFunctionExpression" && node.body.type !== "BlockStatement") {
    insert.before(node.body.start, `(${CALL},`);
    insert.after(node.body.end, ")");
  } else if (/^(?:ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(node.type)) {
    inBlock(node.body);
  } else if (node.type === "CatchClause") inBlock(node.body);
  else if (node.type === "TryStatement" && node.finalizer) inBlock(node.finalizer);
};
