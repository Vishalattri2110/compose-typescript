// @vitest-environment node
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  Alignment, Arrangement, BasicRichText, BasicText, Box, Column, defineTheme, Element, Grid, Icon, Image, Modifier, Row, Spacer, type Content,
} from "../src/framework.ts";
import { CannotDraw, renderShareImage, type ShareImageOptions } from "../src/share-image/index.ts";
import { readJpeg } from "../src/share-image/picture/jpeg.ts";
import { readPng, writePng } from "../src/share-image/picture/packed-png.ts";
import * as material from "../src/material/index.ts";
import * as ui from "../src/ui/index.ts";
import { buildFixture, fixture, type BuiltSite } from "./build-support.ts";
import { drawnFont, packedFont } from "./drawn-font.ts";

/** Every letter is a square of half its size, which makes the pixels easy to foresee. */
const fonts = [{ family: "Blocks", data: drawnFont() }];
const text = { fontFamily: "Blocks", fontSize: "20px", lineHeight: "20px" };
interface Drawn { width: number; at(x: number, y: number): string; data: Uint8Array | Uint8ClampedArray }
const draw = async (content: Content, options: ShareImageOptions = {}): Promise<Drawn> => {
  const { data, width } = readPng(await renderShareImage(content, { width: 200, height: 100, fonts, ...options }));
  return { width, data, at: (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)].map((v) => v.toString(16).padStart(2, "0")).join("") };
};
const page = Modifier.width(200).height(100);
const plate = (color: string, size = 20) => Box({ modifier: Modifier.size(size).background(color).css({ "flex-shrink": "0" }) }, () => {});
/** Where a color begins and ends in a line of pixels. */
const spans = ({ at, width }: Drawn, y: number, color: string): [number, number][] => {
  const found: [number, number][] = [];
  for (let x = 0; x < width; x++) {
    if (at(x, y) !== color) continue;
    if (found.at(-1)?.[1] === x - 1) found.at(-1)![1] = x;
    else found.push([x, x]);
  }
  return found;
};
const failure = (content: Content, options?: ShareImageOptions): Promise<string> => draw(content, options).then(() => "drawn", (error) => (error instanceof CannotDraw ? error.message : `another error: ${error}`));

describe("layout", () => {
  it("places the children of a Row with gaps, weights, and alignment", async () => {
    const drawn = await draw(() => Row({ modifier: page.padding(10), horizontalArrangement: Arrangement.spacedBy(5), verticalAlignment: Alignment.CenterVertically }, () => {
      plate("#ff0000");
      Box({ modifier: Modifier.weight(1).height(40).background("#00ff00") }, () => {});
      Box({ modifier: Modifier.weight(2).height(40).background("#0000ff") }, () => {});
    }));
    // 180 without the padding, 150 without the plate and the gaps, in three parts.
    expect([spans(drawn, 50, "ff0000"), spans(drawn, 50, "00ff00"), spans(drawn, 50, "0000ff")]).toEqual([[[10, 29]], [[35, 84]], [[90, 189]]]);
    expect([drawn.at(12, 39), drawn.at(12, 40), drawn.at(12, 59), drawn.at(12, 60)]).toEqual(["ffffff", "ff0000", "ff0000", "ffffff"]);
  });

  it("spreads the children of a Column, and puts one at the end", async () => {
    const drawn = await draw(() => Column({ modifier: page, verticalArrangement: Arrangement.SpaceBetween, horizontalAlignment: Alignment.End }, () => {
      plate("#ff0000");
      Box({ modifier: Modifier.height(20).background("#00ff00").align("stretch") }, () => {});
      plate("#0000ff");
    }));
    expect([spans(drawn, 0, "ff0000"), spans(drawn, 50, "00ff00"), spans(drawn, 99, "0000ff")]).toEqual([[[180, 199]], [[0, 199]], [[180, 199]]]);
    expect(drawn.at(190, 20)).toBe("ffffff");
  });

  it("stacks the children of a Box, and lines a Grid up", async () => {
    const drawn = await draw(() => Box({ modifier: page.background("#eeeeee"), contentAlignment: Alignment.Center }, () => {
      plate("#ff0000", 60);
      plate("#00ff00");
      Box({ modifier: Modifier.size(10).background("#0000ff").align(Alignment.BottomEnd) }, () => {});
    }));
    expect([drawn.at(71, 21), drawn.at(100, 50), drawn.at(199, 99), drawn.at(5, 5)]).toEqual(["ff0000", "00ff00", "0000ff", "eeeeee"]);
    const grid = await draw(() => Grid({ columns: 3, gap: 10 }, () => { for (const color of ["#ff0000", "#00ff00", "#0000ff", "#ff00ff"]) Box({ modifier: Modifier.height(30).background(color) }, () => {}); }));
    expect([spans(grid, 5, "00ff00"), spans(grid, 45, "ff00ff")]).toEqual([[[70, 129]], [[0, 59]]]);
  });

  it("shrinks what does not fit, wraps when asked to, and keeps a Spacer", async () => {
    const wide = Modifier.width(150).height(20);
    const drawn = await draw(() => Row({ modifier: page }, () => {
      Box({ modifier: wide.background("#ff0000") }, () => {});
      Spacer({ modifier: Modifier.width(20) });
      Box({ modifier: wide.background("#0000ff") }, () => {});
    }));
    expect([spans(drawn, 5, "ff0000"), spans(drawn, 5, "0000ff")]).toEqual([[[0, 89]], [[110, 199]]]);
    const wrapped = await draw(() => Row({ modifier: Modifier.width(200), wrap: true, horizontalArrangement: Arrangement.spacedBy(10) }, () => { for (let i = 0; i < 4; i++) plate("#ff0000", 60); }));
    expect([spans(wrapped, 30, "ff0000"), spans(wrapped, 85, "ff0000")]).toEqual([[[0, 59], [70, 129], [140, 199]], [[0, 59]]]);
  });
});

describe("text", () => {
  /** Letters are 10 wide in this size, and the square of each fills its left half. */
  const letters = (drawn: Drawn, y: number) => spans(drawn, y, "000000").map(([from]) => from);

  it("stands on its baseline, letter by letter, with kerning and letter spacing", async () => {
    expect(letters(await draw(() => BasicText("abc", { style: text })), 12)).toEqual([0, 10, 20]);
    // This font moves V closer to A by 4.
    expect(letters(await draw(() => BasicText("AVA", { style: text })), 12)).toEqual([0, 6, 16]);
    expect(letters(await draw(() => BasicText("abc", { style: { ...text, letterSpacing: "0.1em" } })), 12)).toEqual([0, 12, 24]);
  });

  it("breaks between words, and at the end of a line", async () => {
    const drawn = await draw(() => BasicText("aaa bbb ccc", { as: "p", style: text, modifier: Modifier.width(75) }));
    expect([letters(drawn, 12), letters(drawn, 32)]).toEqual([[0, 10, 20, 40, 50, 60], [0, 10, 20]]);
    const centered = await draw(() => BasicText("aaa bbb", { as: "p", style: text, textAlign: "center", modifier: Modifier.width(60) }));
    expect(letters(centered, 12)).toEqual([15, 25, 35]);
  });

  it("ends with three dots where there is no more room", async () => {
    const one = await draw(() => BasicText("aaaaaaaaaaaaaaa", { style: text, softWrap: false, overflow: "ellipsis", modifier: Modifier.width(64) }));
    // Five letters and the sign, which is as wide as they are.
    expect(letters(one, 12)).toEqual([0, 10, 20, 30, 40, 50]);
    const two = await draw(() => BasicText("aaa bbb ccc ddd eee", { as: "p", style: text, maxLines: 2, modifier: Modifier.width(75) }));
    expect([letters(two, 12).length, letters(two, 32).length, letters(two, 52).length]).toEqual([6, 6, 0]);
  });

  it("mixes styles in one paragraph, and draws a line below", async () => {
    const drawn = await draw(() => BasicRichText({ style: text }, () => {
      BasicText("aa ");
      BasicText("bb", { color: "#ff0000", textDecoration: "underline" });
      BasicText(" c");
    }));
    expect([letters(drawn, 12), spans(drawn, 12, "ff0000").map(([from]) => from)]).toEqual([[0, 10, 60], [30, 40]]);
    expect([14, 15, 16, 17, 18, 19].some((y) => spans(drawn, y, "ff0000").some(([from, to]) => from === 30 && to === 49))).toBe(true);
  });

  it("reads TTF and WOFF2, and the bold end of a variable font", async () => {
    const heavy = (data: Uint8Array) => draw(() => BasicText("aaa", { style: { ...text, fontWeight: 900 } }), { fonts: [{ family: "Blocks", data }] });
    // At 900, the squares of this font fill the whole letter.
    const drawn = await heavy(drawnFont({ isVariable: true }));
    expect(spans(drawn, 12, "000000")).toEqual([[0, 29]]);
    expect((await heavy(packedFont({ isVariable: true }))).data).toEqual(drawn.data);
  });
});

describe("looks", () => {
  it("draws corners, borders, gradients, and shadows", async () => {
    const drawn = await draw(() => Box({ modifier: Modifier.size(80).margin(10).background("#00ff00").border(4, "#ff0000").borderRadius(20).shadow("30px 0 0 #0000ff") }, () => {}));
    expect([drawn.at(11, 11), drawn.at(50, 11), drawn.at(50, 50), drawn.at(110, 50)]).toEqual(["ffffff", "ff0000", "00ff00", "0000ff"]);
    const faded = await draw(() => Box({ modifier: page.background("linear-gradient(90deg, #000, #fff)") }, () => {}));
    expect([0, 100, 199].map((x) => parseInt(faded.at(x, 5).slice(0, 2), 16))).toEqual([1, 128, 254]);
    const soft = await draw(() => Box({ modifier: Modifier.size(40).margin(30).shadow("0 0 20px #000") }, () => {}));
    const [near, far] = [parseInt(soft.at(28, 50).slice(0, 2), 16), parseInt(soft.at(14, 50).slice(0, 2), 16)];
    expect([near > 100 && near < 170, far > near, soft.at(50, 50)]).toEqual([true, true, "ffffff"]);
  });

  it("follows a theme, its colors, and the mode", async () => {
    const { theme, ThemeScope } = defineTheme({
      name: "card", colors: { paper: { light: "#ffffff", dark: "#101010" }, ink: { light: "#ff0000", dark: "#00ff00" }, red: "oklch(0.628 0.2577 29.23)", soft: (t) => `color-mix(in srgb, ${t.colors.ink} 50%, ${t.colors.paper})` },
      page: { background: "paper" },
    });
    const card = () => Row(() => {
      plate(theme.colors.ink);
      plate(theme.colors.soft);
      ThemeScope({ mode: "dark" }, () => plate(theme.colors.ink));
      ThemeScope({ colors: { ink: "#0000ff" } }, () => plate(theme.colors.soft));
      Box({ modifier: Modifier.size(20).background("#aaaaaa").dark((m) => m.background("#bbbbbb")) }, () => {});
      plate(theme.colors.red);
    });
    const row = async (mode: "light" | "dark") => { const drawn = await draw(card, { style: theme, mode }); return [10, 30, 50, 70, 90, 110, 150].map((x) => drawn.at(x, 10)); };
    expect(await row("light")).toEqual(["ff0000", "ff8080", "00ff00", "8080ff", "aaaaaa", "ff0000", "ffffff"]);
    expect(await row("dark")).toEqual(["00ff00", "088808", "00ff00", "080888", "bbbbbb", "ff0000", "101010"]);
  });

  it("shows pictures, icons, opacity, and what is cut off", async () => {
    const picture = await writePng({ width: 2, height: 1, data: Uint8Array.of(255, 0, 0, 255, 0, 0, 255, 255) });
    const drawn = await draw(() => Row(() => {
      Image({ src: "/two.png", contentDescription: "", width: 2, height: 1, contentScale: "fill", modifier: Modifier.size(40) });
      Box({ modifier: Modifier.size(40).clip("50%").alpha(0.5) }, () => plate("#000000", 40));
      Icon("M0 12h24", { size: 40, strokeWidth: 6, modifier: Modifier.color("#00ff00") });
    }), { readFile: (address) => (address === "/two.png" ? picture : Promise.reject(new Error("not there"))) });
    expect([drawn.at(2, 20), drawn.at(37, 20), drawn.at(41, 1), drawn.at(60, 20), drawn.at(100, 20), drawn.at(100, 5)]).toEqual(["ff0000", "0000ff", "ffffff", "808080", "00ff00", "ffffff"]);
  });

  it("draws components of both design systems", async () => {
    const options = { style: undefined, fonts: ["system-ui", "Roboto"].map((family) => ({ family, data: drawnFont({ isVariable: true }) })), width: 400, height: 300 };
    const drawn = await draw(() => Column({ modifier: Modifier.width(400).height(300).padding(20), verticalArrangement: Arrangement.spacedBy(10) }, () => {
      ui.Card(() => { ui.Text("aaa"); ui.Badge({ count: 3 }); ui.Button({ onClick: () => {} }, () => ui.Text("go")); ui.Avatar({ name: "Ana Bo" }); ui.HorizontalDivider(); });
      material.Card(() => material.CardContent(() => { material.Typography("bbb", { variant: "h5" }); material.Chip({ label: "b", color: "primary" }); material.Button({ variant: "contained" }, () => material.Typography("go")); }));
    }), options);
    const seen = new Set(Array.from({ length: 400 * 300 }, (_, i) => drawn.at(i % 400, Math.floor(i / 400))));
    // The key of Compose UI, and the chip and the button of Compose Material.
    for (const color of ["ff7a1a", "1976d2", "ffffff"]) expect(seen).toContain(color);
  });
});

describe("what cannot be drawn", () => {
  it("is an error that names it, and never a wrong picture", async () => {
    const write = (words: string) => () => BasicText(words, { style: text });
    const styled = (css: Record<string, string>) => () => Box({ modifier: Modifier.size(20).css(css) }, () => BasicText("here", { style: text }));
    const cases: [Content, string][] = [
      [write("مرحبا"), "Arabic"], [write("नमस्ते"), "scripts of India"], [write("ok 🎉"), "emoji"], [write("שלום"), "Hebrew"], [write("日本"), 'no letter "日"'],
      [() => BasicText("a", { style: { fontFamily: "Inter" } }), "no font file for Inter"],
      [() => BasicText("a", { style: { ...text, fontWeight: 700 } }), "no bold file"], [() => BasicText("a", { style: text, fontStyle: "italic" }), "no italic file"],
      [styled({ filter: "blur(3px)" }), "filter: blur(3px)"], [styled({ rotate: "10deg" }), "rotate"], [styled({ "backdrop-filter": "blur(2px)" }), "backdrop-filter"], [styled({ "clip-path": "circle(5px)" }), "clip-path"],
      [styled({ background: "conic-gradient(red, blue)" }), "conic-gradient"], [styled({ color: "lab(50% 20 20)" }), "lab(50% 20 20)"], [styled({ border: "2px dashed red" }), '"dashed"'],
      [styled({ "mix-blend-mode": "multiply" }), "mix-blend-mode"], [styled({ width: "10cqmin" }), "10cqmin"],
      [() => Element("input"), "<input>"], [() => Element("video"), "<video>"], [() => Image({ src: "/a.png", contentDescription: "" }), "readFile"],
    ];
    for (const [content, words] of cases) expect(await failure(content), words).toContain(words);
    // It says which element it is about.
    expect(await failure(styled({ filter: "blur(3px)" }))).toContain('on <div> with "here"');
  });

  it("does not trip over what makes no difference on a picture", async () => {
    const m = Modifier.size(20).background("#ff0000").css({ transition: "all 1s", cursor: "pointer", filter: "none", "will-change": "transform", "scroll-margin": "4px" }).hover((h) => h.css({ filter: "blur(2px)" }));
    expect((await draw(() => Box({ modifier: m }, () => {}))).at(5, 5)).toBe("ff0000");
  });

  it("ends for broken fonts and pictures", async () => {
    let seed = 11;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const spoiled = (file: Uint8Array, changes: number) => {
      const bytes = Uint8Array.from(file);
      for (let n = 0; n < changes; n++) bytes[Math.floor(random() * bytes.length)] = Math.floor(random() * 256);
      return random() < 0.2 ? bytes.subarray(0, Math.floor(random() * bytes.length)) : bytes;
    };
    const start = performance.now();
    for (let i = 0; i < 150; i++) {
      const data = spoiled((i % 2 ? drawnFont : packedFont)({ isVariable: i % 4 > 1 }), 1 + (i % 5));
      expect(await failure(() => BasicText("AVa…", { style: { ...text, fontWeight: 400 } }), { fonts: [{ family: "Blocks", data }], width: 60, height: 30 })).toMatch(/^(drawn|Share image: )/);
    }
    const photo = new Uint8Array(await readFile(join(import.meta.dirname, "image-fixtures/scene.jpg")));
    const steps = new Uint8Array(await readFile(join(import.meta.dirname, "image-fixtures/scene-progressive.jpg")));
    for (let i = 0; i < 150; i++) {
      try {
        readJpeg(spoiled(i % 2 ? photo : steps, 1 + (i % 8)));
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
    expect(performance.now() - start).toBeLessThan(20_000);
  }, 60_000);
});

describe("JPEG", () => {
  it("is read as other programs read it, in one go and in steps", async () => {
    const expected = readPng(new Uint8Array(await readFile(join(import.meta.dirname, "image-fixtures/scene.png"))));
    for (const name of ["scene.jpg", "scene-progressive.jpg"]) {
      const read = readJpeg(new Uint8Array(await readFile(join(import.meta.dirname, "image-fixtures", name))));
      expect([read.width, read.height]).toEqual([expected.width, expected.height]);
      const apart = [...read.data].reduce((sum, v, i) => sum + Math.abs(v - expected.data[i]), 0) / read.data.length;
      expect(apart, name).toBeLessThan(0.8);
    }
  });
});

describe("in an app", () => {
  /** Inside the fixture folder, because "compose-typescript" is found from there. */
  const buildWith = async (files: Record<string, string>, use: (site: BuiltSite) => Promise<void>) => {
    const root = await mkdtemp(join(import.meta.dirname, "fixture/.share-"));
    try {
      await cp(fixture("api"), root, { recursive: true, filter: (file) => !file.includes("node_modules") });
      await writeFile(join(root, "src/blocks.ttf"), drawnFont());
      for (const [file, code] of Object.entries(files)) await writeFile(join(root, "src", file), code);
      const site = await buildFixture(root);
      try {
        await use(site);
      } finally {
        await site.dispose();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  };
  const DRAW = 'renderShareImage(() => BasicText("abc"), { width: 60, height: 30, fonts: [{ family: "Blocks", data: blocks }] })';
  const IMPORTS = 'import { BasicText } from "compose-typescript";\nimport { renderShareImage } from "compose-typescript/share-image";\nimport blocks from "../blocks.ttf?inline";\n';

  it("answers from a route, and leaves nothing in the code of a page", async () => {
    const route = `import { apiRoute } from "compose-typescript/server";\n${IMPORTS}export default apiRoute({ get: async () => new Response(await ${DRAW}, { headers: { "content-type": "image/png" } }) });\n`;
    // A page may use it as well, as long as only its load() does.
    const page = `${IMPORTS}export const rendering = "server";\nexport const load = async () => ({ bytes: (await ${DRAW}).length });\nconst CardPage = ({ data }: { data: { bytes: number } }) => BasicText(\`Card of \${data.bytes}\`);\nexport default CardPage;\n`;
    await buildWith({ "api/card.ts": route, "pages/card.ts": page }, async (site) => {
      const { handler } = await import(/* @vite-ignore */ pathToFileURL(join(site.dir, "dist-server/handler.mjs")).href);
      const answer: Response = await handler(new Request("https://shop.test/api/card"));
      const { width, height } = readPng(new Uint8Array(await answer.arrayBuffer()));
      expect([answer.status, width, height]).toEqual([200, 60, 30]);
      expect(await (await handler(new Request("https://shop.test/card"))).text()).toMatch(/Card of \d{3}/);
      const names = (await readdir(join(site.dir, "dist"), { recursive: true })).filter((name) => /\.(js|html)$/.test(name));
      const code = (await Promise.all(names.map((name) => readFile(join(site.dir, "dist", name), "utf8")))).join("\n");
      expect(code).toContain("Card of");
      expect(code).not.toMatch(/Share image|cannot be drawn|aliceblue|glyf|IHDR|renderShareImage/);
    });
  }, 60_000);

  it("is an error of the build when the browser would need it", async () => {
    const page = `${IMPORTS}import { Button, Text } from "compose-typescript/ui";\nconst CardPage = () => Button({ onClick: () => void ${DRAW} }, () => Text("Draw"));\nexport default CardPage;\n`;
    await expect(buildWith({ "pages/card.ts": page }, async () => {})).rejects.toThrow("compose-typescript/share-image only runs on the server");
  }, 60_000);
});
