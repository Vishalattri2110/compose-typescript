import { addGuards, GUARD } from "./guards.ts";
import { isNode, problemAt, type Problem, type SyntaxNode } from "./syntax.ts";

/**
 * Takes the types out of TypeScript by writing spaces over them. Everything else stays in its line, so a line of the result is
 * the same line of what somebody typed, and no source map is needed.
 */

/** Syntax that makes code instead of only describing it. Spaces cannot replace it. */
const NEEDS_CODE: Record<string, string> = {
  TSEnumDeclaration: 'The playground cannot run an enum. A union of texts does the same: type Side = "left" | "right".',
  TSModuleDeclaration: "The playground cannot run a namespace. An object does the same.",
  TSImportEqualsDeclaration: 'Write import { name } from "..." instead of import name = ...',
  TSExportAssignment: "Write export default instead of export =",
};
const REMOVED = /^(?:TSInterfaceDeclaration|TSTypeAliasDeclaration|TSDeclareFunction|TSNamespaceExportDeclaration)$/;
const REMOVED_MEMBERS = /^(?:TSIndexSignature|TSDeclareMethod|TSAbstract\w+)$/;
/** Where a node holds types, which are no part of the program. */
const TYPES = ["typeAnnotation", "typeParameters", "typeArguments", "superTypeParameters", "superTypeArguments", "returnType"];
const WORD = /(?:public|private|protected|readonly|override|abstract|declare|static|async|accessor|get|set)\b/y;
const STAYS = /^(?:static|async|accessor|get|set)$/;
const FUNCTION = /^(?:ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/;
const ENDS_WITH_LINE = /^(?:VariableDeclaration|ExpressionStatement|ReturnStatement|ThrowStatement|PropertyDefinition|Export\w+Declaration)$/;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

const isRemoved = (node: SyntaxNode | null | undefined): boolean => Boolean(node && (REMOVED.test(node.type) || node.declare));

export const stripTypes = (source: string, ast: SyntaxNode): { code: string; problems: Problem[] } => {
  const out = source.split("");
  const problems: Problem[] = [];
  const opening = new Map<number, string>();
  const closing = new Map<number, string>();
  const insert = {
    before: (at: number, text: string) => void opening.set(at, (opening.get(at) ?? "") + text),
    // What starts later ends first.
    after: (at: number, text: string) => void closing.set(at, text + (closing.get(at) ?? "")),
  };

  const blank = (from: number, to: number) => { for (let i = from; i < to; i++) if (!LINE_BREAK.test(out[i])) out[i] = " "; };
  const blankNode = (node: SyntaxNode | null | undefined) => { if (node) blank(node.start, node.end); };
  /** The line before may have no ";" and would go on in the line after. */
  const removeStatement = (node: SyntaxNode) => { blankNode(node); out[node.start] = ";"; };
  const spansLines = (node: SyntaxNode): boolean => LINE_BREAK.test(source.slice(node.start, node.end));
  const skipSpace = (at: number): number => {
    const space = /(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
    space.lastIndex = at;
    return at + space.exec(source)![0].length;
  };
  const blankInList = (node: SyntaxNode) => {
    const next = skipSpace(node.end);
    blank(node.start, source[next] === "," ? next + 1 : node.end);
  };

  /** `private readonly` in front of a name. */
  const blankModifiers = (from: number, to: number) => {
    for (let at = from; at < to; at = skipSpace(at)) {
      WORD.lastIndex = at;
      const word = WORD.exec(source)?.[0];
      if (!word) return;
      if (!STAYS.test(word)) blank(at, at + word.length);
      at += word.length;
    }
  };

  const visitFunction = (node: SyntaxNode) => {
    const isArrow = node.type === "ArrowFunctionExpression";
    if (node.params[0]?.type === "Identifier" && node.params[0].name === "this") blankInList(node.params[0]);
    // `async` and "(", and ")" and "=>", have to be in one line.
    if (isArrow && node.async && node.typeParameters && spansLines(node.typeParameters)) {
      out[skipSpace(node.typeParameters.end)] = " ";
      insert.before(node.typeParameters.start, "(");
    }
    if (isArrow && node.returnType && spansLines(node.returnType)) {
      out[source.lastIndexOf(")", node.returnType.start)] = " ";
      insert.after(node.returnType.end, ")");
    }
    const kept: string[] = [];
    for (const param of node.params) if (param.type === "TSParameterProperty") {
      const target = param.parameter;
      blankModifiers(param.start, target.start);
      kept.push((target.type === "AssignmentPattern" ? target.left : target).name);
    }
    if (!kept.length) return;
    // `this` is only there after super().
    const start = node.body.body.find((statement: SyntaxNode) => statement.expression?.callee?.type === "Super");
    insert.before(start?.end ?? node.body.start + 1, `;${kept.map((name) => `this.${name}=${name};`).join("")}`);
  };

  const visitClass = (node: SyntaxNode) => {
    if (node.abstract) blankModifiers(node.start, node.body.start);
    if (node.implements?.length) blank(source.lastIndexOf("implements", node.implements[0].start), node.body.start);
    for (const member of node.body.body as SyntaxNode[]) {
      if (REMOVED_MEMBERS.test(member.type) || member.abstract || member.declare || (member.type === "MethodDefinition" && !member.value.body)) {
        removeStatement(member);
        member.type = "Removed";
      } else if (member.key) {
        blankModifiers(member.start, member.key.start);
        // `private [name]` after a line without ";" would belong to that line.
        if (out[member.start] === " ") out[member.start] = ";";
        const mark = skipSpace(member.computed ? skipSpace(member.key.end) + 1 : member.key.end);
        if ((member.optional && source[mark] === "?") || (member.definite && source[mark] === "!")) out[mark] = " ";
      }
    }
  };

  const visitExpressionWithType = (node: SyntaxNode) => {
    const { expression } = node;
    const type: SyntaxNode | undefined = node.typeAnnotation ?? node.typeArguments ?? node.typeParameters;
    if (node.type === "TSTypeAssertion") blank(node.start, expression.start);
    else if (node.type === "TSNonNullExpression") out[node.end - 1] = " ";
    else if (node.type === "TSInstantiationExpression") blankNode(type);
    else blank(source.lastIndexOf(node.type === "TSAsExpression" ? "as" : "satisfies", type!.start - 1), node.end);
    visit(expression);
  };

  const visit = (node: SyntaxNode): void => {
    if (node.type === "Removed") return;
    if (NEEDS_CODE[node.type] && !node.declare) return void problems.push(problemAt(NEEDS_CODE[node.type], source, node.start));
    if (node.type === "Decorator") return void problems.push(problemAt("The playground cannot run decorators.", source, node.start));
    if (isRemoved(node) || isRemoved(node.declaration) || node.importKind === "type" || node.exportKind === "type") return removeStatement(node);

    if (/^TS(?:As|Satisfies|NonNull|Instantiation|Type)(?:Expression|Assertion)$/.test(node.type)) return visitExpressionWithType(node);
    if (node.type === "ClassDeclaration" || node.type === "ClassExpression") visitClass(node);
    if (FUNCTION.test(node.type)) visitFunction(node);
    for (const specifier of node.specifiers ?? []) {
      if (specifier.importKind !== "type" && specifier.exportKind !== "type") continue;
      blankInList(specifier);
      specifier.type = "Removed";
    }
    if (node.type === "Identifier" && node.name === GUARD) problems.push(problemAt(`${GUARD} is a name of the playground. Take another one.`, source, node.start));
    addGuards(node, insert);

    // `name?: Type` and `name!: Type`: the type is part of the name.
    if (node.type === "Identifier" && (node.typeAnnotation || node.optional)) blank(node.start + node.name.length, node.typeAnnotation?.end ?? node.end);
    else if (node.optional && node.typeAnnotation) out[source.lastIndexOf("?", node.typeAnnotation.start)] = " ";
    for (const key of TYPES) blankNode(node[key]);
    for (const key in node) {
      if (TYPES.includes(key) || key === "implements") continue;
      // `{ name }` has the same place twice.
      if (key === "key" && node.shorthand) continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach((child) => isNode(child) && visit(child));
      else if (isNode(value)) visit(value);
    }
    endStatements(node.body);
    endStatements(node.consequent);
  };
  /** `const a = b as Type` ended with its type, not with ";". The next line must not become a part of it. */
  const endStatements = (statements: unknown) => {
    if (!Array.isArray(statements)) return;
    for (const { type, end } of statements) if (ENDS_WITH_LINE.test(type) && out[end - 1] === " ") closing.set(end, `${closing.get(end) ?? ""};`);
  };
  visit(ast);

  const code = out.map((char, at) => (closing.get(at) ?? "") + (opening.get(at) ?? "") + char).join("") + (closing.get(source.length) ?? "");
  return { code, problems };
};
