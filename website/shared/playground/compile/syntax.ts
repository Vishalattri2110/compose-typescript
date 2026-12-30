/** A part of the syntax tree, in the form of ESTree with TypeScript in it. */
export interface SyntaxNode {
  type: string;
  start: number;
  end: number;
  [key: string]: any;
}
/** Something wrong with the code. */
export interface Problem {
  message: string;
  /** From 1. Not there when it is about the program as a whole. */
  line?: number;
  column?: number;
}

export const isNode = (value: unknown): value is SyntaxNode => typeof value === "object" && value !== null && typeof (value as SyntaxNode).type === "string";
export const childrenOf = (node: SyntaxNode): SyntaxNode[] => Object.values(node).flatMap((value) => (Array.isArray(value) ? value.filter(isNode) : isNode(value) ? [value] : []));

export const problemAt = (message: string, code: string, at: number): Problem => {
  const before = code.slice(0, at).split("\n");
  return { message, line: before.length, column: before.at(-1)!.length + 1 };
};
