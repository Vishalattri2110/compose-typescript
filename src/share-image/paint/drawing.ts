import { CannotDraw } from "../cannot-draw.ts";
import { nameOf, type CardElement } from "../element-tree.ts";
import type { Style } from "../style/cascade.ts";
import type { Color } from "../style/colors.ts";
import type { Canvas } from "./canvas.ts";
import { maskOf } from "./mask.ts";
import { addCubic, addQuadratic, moved, roundedRect, type Matrix, type Rect, type Shape } from "./path.ts";

const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

interface Line { points: number[]; isClosed: boolean }

const arcTo = (to: number[], x0: number, y0: number, rx: number, ry: number, turn: number, isLarge: boolean, isClockwise: boolean, x: number, y: number): void => {
  if (!rx || !ry || (x0 === x && y0 === y)) return void to.push(x, y);
  // https://www.w3.org/TR/SVG2/implnote.html#ArcConversionEndpointToCenter
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  const [dx, dy] = [(x0 - x) / 2, (y0 - y) / 2];
  const [u, v] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  let [a, b] = [Math.abs(rx), Math.abs(ry)];
  const over = (u / a) ** 2 + (v / b) ** 2;
  if (over > 1) [a, b] = [a * Math.sqrt(over), b * Math.sqrt(over)];
  const under = Math.max(0, (a * a * b * b - a * a * v * v - b * b * u * u) / (a * a * v * v + b * b * u * u));
  const by = (isLarge === isClockwise ? -1 : 1) * Math.sqrt(under);
  const [cu, cv] = [(by * a * v) / b, (-by * b * u) / a];
  const [cx, cy] = [cos * cu - sin * cv + (x0 + x) / 2, sin * cu + cos * cv + (y0 + y) / 2];
  const start = Math.atan2((v - cv) / b, (u - cu) / a);
  let sweep = Math.atan2((-v - cv) / b, (-u - cu) / a) - start;
  if (isClockwise && sweep < 0) sweep += 2 * Math.PI;
  if (!isClockwise && sweep > 0) sweep -= 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) * 16));
  for (let i = 1; i <= steps; i++) {
    const angle = start + (sweep * i) / steps;
    const [p, q] = [a * Math.cos(angle), b * Math.sin(angle)];
    to.push(cos * p - sin * q + cx, sin * p + cos * q + cy);
  }
};

/** The "d" of a path. `detail` makes curves as fine as they will be seen. */
export const readPath = (d: string, detail: number): Line[] => {
  const lines: Line[] = [];
  const tokens = d.match(/[a-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? [];
  let at = 0;
  let [x, y, startX, startY, lastX, lastY]: number[] = [0, 0, 0, 0, 0, 0];
  let [command, before, line]: [string, string, Line | null] = ["", "", null];
  // Flags may stand together with what follows, as in "a1 1 0 01.5.5".
  const flag = (): boolean => {
    const token = tokens[at];
    if (token.length > 1 && /^[01]/.test(token)) tokens[at] = token.slice(1);
    else at++;
    return token[0] === "1";
  };
  const number = (): number => {
    const value = Number(tokens[at++]);
    if (Number.isNaN(value)) throw new CannotDraw(`the path "${d.slice(0, 40)}" is not complete.`);
    return value;
  };
  const begin = (): number[] => {
    if (!line) lines.push((line = { points: [x * detail, y * detail], isClosed: false }));
    return line.points;
  };
  while (at < tokens.length) {
    if (/[a-z]/i.test(tokens[at])) command = tokens[at++];
    else if (!command || /z/i.test(command)) throw new CannotDraw(`the path "${d.slice(0, 40)}" is not known.`);
    const [isOwn, kind] = [command === command.toLowerCase(), command.toUpperCase()];
    const [ox, oy] = isOwn ? [x, y] : [0, 0];
    const s = detail;
    if (kind === "Z") {
      if (line) (line as Line).isClosed = true;
      [x, y, line] = [startX, startY, null];
    } else if (kind === "M") {
      [x, y] = [ox + number(), oy + number()];
      [startX, startY, line] = [x, y, null];
      begin();
      command = isOwn ? "l" : "L";
    } else if (kind === "L" || kind === "H" || kind === "V") {
      const points = begin();
      if (kind !== "V") x = ox + number();
      if (kind !== "H") y = oy + number();
      points.push(x * s, y * s);
    } else if (kind === "C" || kind === "S") {
      const points = begin();
      const [a, b] = kind === "C" ? [ox + number(), oy + number()] : /[CS]/i.test(before) ? [2 * x - lastX, 2 * y - lastY] : [x, y];
      const [c, e, toX, toY] = [ox + number(), oy + number(), ox + number(), oy + number()];
      addCubic(points, x * s, y * s, a * s, b * s, c * s, e * s, toX * s, toY * s);
      [lastX, lastY, x, y] = [c, e, toX, toY];
    } else if (kind === "Q" || kind === "T") {
      const points = begin();
      const [a, b] = kind === "Q" ? [ox + number(), oy + number()] : /[QT]/i.test(before) ? [2 * x - lastX, 2 * y - lastY] : [x, y];
      const [toX, toY] = [ox + number(), oy + number()];
      addQuadratic(points, x * s, y * s, a * s, b * s, toX * s, toY * s);
      [lastX, lastY, x, y] = [a, b, toX, toY];
    } else if (kind === "A") {
      const points = begin();
      const [rx, ry, turn] = [number(), number(), number()];
      const [isLarge, isClockwise] = [flag(), flag()];
      const [toX, toY] = [ox + number(), oy + number()];
      arcTo(points, x * s, y * s, rx * s, ry * s, turn, isLarge, isClockwise, toX * s, toY * s);
      [x, y] = [toX, toY];
    } else throw new CannotDraw(`"${command}" in a path is not known.`);
    before = kind;
  }
  return lines;
};

const disc = (x: number, y: number, radius: number): number[] => {
  const steps = Math.max(8, Math.ceil(Math.sqrt(radius) * 12));
  return Array.from({ length: steps * 2 }, (_, i) => {
    const angle = ((i >> 1) / steps) * 2 * Math.PI;
    return i % 2 ? y + radius * Math.sin(angle) : x + radius * Math.cos(angle);
  });
};
const clockwise = (line: number[]): number[] => {
  let area = 0;
  for (let i = 0; i < line.length; i += 2) area += line[i] * line[(i + 3) % line.length] - line[(i + 2) % line.length] * line[i + 1];
  if (area >= 0) return line;
  const back: number[] = [];
  for (let i = line.length - 2; i >= 0; i -= 2) back.push(line[i], line[i + 1]);
  return back;
};

/** A line with a width: one bar for each piece, and what joins and ends them. They overlap, and a pixel is never covered twice. */
const strokeShape = (lines: Line[], width: number, cap: string, join: string): Shape => {
  const half = width / 2;
  const shape: Shape = [];
  for (const { points, isClosed } of lines) {
    const own: number[] = [];
    for (let i = 0; i < points.length; i += 2) if (!i || Math.hypot(points[i] - own.at(-2)!, points[i + 1] - own.at(-1)!) > 1e-4) own.push(points[i], points[i + 1]);
    if (isClosed && own.length > 4 && Math.hypot(own[0] - own.at(-2)!, own[1] - own.at(-1)!) > 1e-4) own.push(own[0], own[1]);
    const count = own.length / 2;
    if (count === 1) {
      if (cap === "round") shape.push(disc(own[0], own[1], half));
      continue;
    }
    const direction = (i: number): [number, number] => {
      const [dx, dy] = [own[i * 2 + 2] - own[i * 2], own[i * 2 + 3] - own[i * 2 + 1]];
      const size = Math.hypot(dx, dy);
      return [dx / size, dy / size];
    };
    for (let i = 0; i < count - 1; i++) {
      const [dx, dy] = direction(i);
      const [nx, ny] = [-dy * half, dx * half];
      const isStart = !isClosed && i === 0 && cap === "square" ? half : 0;
      const isEnd = !isClosed && i === count - 2 && cap === "square" ? half : 0;
      const [ax, ay, bx, by] = [own[i * 2] - dx * isStart, own[i * 2 + 1] - dy * isStart, own[i * 2 + 2] + dx * isEnd, own[i * 2 + 3] + dy * isEnd];
      shape.push(clockwise([ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny]));
    }
    for (let i = 0; i < count; i++) {
      const isEdge = i === 0 || i === count - 1;
      const [x, y] = [own[i * 2], own[i * 2 + 1]];
      if (isEdge && !isClosed) {
        if (cap === "round") shape.push(disc(x, y, half));
        continue;
      }
      if (i === 0) continue;
      const [ax, ay] = direction(i - 1);
      const [bx, by] = direction(i === count - 1 ? 0 : i);
      const turn = ax * by - ay * bx;
      if (Math.abs(turn) < 1e-6 && ax * bx + ay * by > 0) continue;
      if (join === "round") {
        shape.push(disc(x, y, half));
        continue;
      }
      const side = turn > 0 ? -1 : 1;
      const [px, py, qx, qy] = [x - ay * half * side, y + ax * half * side, x - by * half * side, y + bx * half * side];
      const corner = [x, y, px, py];
      const [mx, my] = [px + qx - 2 * x, py + qy - 2 * y];
      const long = Math.hypot(mx, my) / 2;
      // Too sharp a corner is cut off, as the limit of SVG says.
      if (join === "miter" && long > half / 4) corner.push(x + (mx / 2 / long) * (half * half / long), y + (my / 2 / long) * (half * half / long));
      corner.push(qx, qy);
      shape.push(clockwise(corner));
    }
  }
  return shape;
};

const readTransform = (text: string): Matrix => {
  let all: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, name, inside] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const [a = 0, b, c, d, e, f] = inside.trim().split(/[\s,]+/).map(Number);
    const angle = (a * Math.PI) / 180;
    const turn: Matrix = [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0];
    const own: Matrix | null = name === "translate" ? [1, 0, 0, 1, a, b ?? 0] : name === "scale" ? [a, 0, 0, b ?? a, 0, 0] : name === "matrix" ? [a, b, c, d, e, f]
      : name === "rotate" ? (b === undefined ? turn : times(times([1, 0, 0, 1, b, c], turn), [1, 0, 0, 1, -b, -c])) : null;
    if (!own || own.some((v) => !Number.isFinite(v))) throw new CannotDraw(`transform="${text}" is not known.`);
    all = times(all, own);
  }
  return all;
};

const numbers = (text: string | undefined): number[] => (text ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);

/** The picture inside of an <svg>: paths and plain shapes, filled or as lines. */
export const drawSvg = (canvas: Canvas, svg: CardElement, rect: Rect, styleOf: (element: CardElement, around: Style) => Style, style: Style): void => {
  const [left = 0, top = 0, width = rect.width, height = rect.height] = numbers(svg.attributes.get("viewBox"));
  if (!(width > 0 && height > 0)) return;
  const how = svg.attributes.get("preserveAspectRatio") ?? "xMidYMid meet";
  if (!/^(none|xMidYMid( meet| slice)?)$/.test(how)) throw new CannotDraw(`preserveAspectRatio="${how}" is not known.`);
  const [fx, fy] = [rect.width / width, rect.height / height];
  const by = how.endsWith("slice") ? Math.max(fx, fy) : Math.min(fx, fy);
  const [sx, sy] = how === "none" ? [fx, fy] : [by, by];
  const whole: Matrix = [sx, 0, 0, sy, rect.x + (rect.width - width * sx) / 2 - left * sx, rect.y + (rect.height - height * sy) / 2 - top * sy];

  const linesOf = (element: CardElement, style: Style, detail: number): Line[] => {
    const value = (name: string, base = width): number => {
      const text = element.attributes.get(name) ?? style.variables.get(name);
      return text === undefined ? 0 : style.lengthOf(text, base) ?? 0;
    };
    const s = detail;
    switch (element.tag) {
      case "path": return readPath(element.attributes.get("d") ?? "", detail);
      case "line": return [{ points: [value("x1") * s, value("y1", height) * s, value("x2") * s, value("y2", height) * s], isClosed: false }];
      case "polyline": case "polygon": return [{ points: numbers(element.attributes.get("points")).map((v) => v * s), isClosed: element.tag === "polygon" }];
      case "circle": case "ellipse": {
        const [rx, ry] = element.tag === "circle" ? [value("r"), value("r")] : [value("rx"), value("ry", height)];
        const corner = { x: rx * s, y: ry * s };
        return rx > 0 && ry > 0 ? [{ points: roundedRect({ x: (value("cx") - rx) * s, y: (value("cy", height) - ry) * s, width: 2 * rx * s, height: 2 * ry * s }, [corner, corner, corner, corner]), isClosed: true }] : [];
      }
      default: {
        const [w, h] = [value("width"), value("height", height)];
        const rx = Math.min(w / 2, value(element.attributes.has("rx") ? "rx" : "ry"));
        const ry = Math.min(h / 2, value(element.attributes.has("ry") ? "ry" : "rx", height));
        const corner = { x: rx * s, y: ry * s };
        return w > 0 && h > 0 ? [{ points: roundedRect({ x: value("x") * s, y: value("y", height) * s, width: w * s, height: h * s }, [corner, corner, corner, corner]), isClosed: true }] : [];
      }
    }
  };
  const draw = (element: CardElement, around: Style, matrix: Matrix): void => {
    if (["title", "desc", "metadata"].includes(element.tag)) return;
    if (!["g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"].includes(element.tag)) throw new CannotDraw(`<${element.tag}> inside of an <svg> cannot be drawn.`);
    for (const name of ["clip-path", "mask", "filter", "marker-end", "marker-start"]) if (element.attributes.has(name)) throw new CannotDraw(`${name} inside of an <svg> cannot be drawn.`);
    const style = styleOf(element, around);
    if (style.get("display") === "none") return;
    const own = element.attributes.has("transform") ? times(matrix, readTransform(element.attributes.get("transform")!)) : matrix;
    const inside = () => {
      if (element.tag === "g") {
        for (const child of element.children) draw(child, style, own);
        return;
      }
      if (style.get("visibility") !== "visible") return;
      const detail = Math.sqrt(Math.abs(own[0] * own[3] - own[1] * own[2])) || 1;
      const lines = linesOf(element, style, detail);
      const toScreen: Matrix = [own[0] / detail, own[1] / detail, own[2] / detail, own[3] / detail, own[4], own[5]];
      const paint = (name: "fill" | "stroke"): Color | null => {
        const value = style.get(name);
        if (value === "none") return null;
        if (/^url\(/.test(value)) throw new CannotDraw(`${name}="${value}" cannot be drawn (on ${nameOf(svg)}). Plain colors work.`);
        const [r, g, b, a] = style.colorOf(value);
        return [r, g, b, a * (style.lengthOf(style.get(`${name}-opacity`), 1) ?? 1)];
      };
      const fill = paint("fill");
      if (fill && element.tag !== "line") canvas.fill(maskOf(moved(lines.map(({ points }) => points), toScreen), canvas, style.get("fill-rule") === "evenodd"), fill);
      const stroke = paint("stroke");
      const thick = (style.lengthOf(style.get("stroke-width"), Math.hypot(width, height) / Math.SQRT2) ?? 1) * detail;
      if (!stroke || !(thick > 0)) return;
      if (style.get("stroke-dasharray") !== "none") throw new CannotDraw(`a line with gaps (stroke-dasharray) cannot be drawn (on ${nameOf(svg)}).`);
      canvas.fill(maskOf(moved(strokeShape(lines, thick, style.get("stroke-linecap"), style.get("stroke-linejoin")), toScreen), canvas), stroke);
    };
    canvas.together(style.lengthOf(style.get("opacity"), 1) ?? 1, inside);
  };
  for (const child of svg.children) draw(child, style, whole);
};
