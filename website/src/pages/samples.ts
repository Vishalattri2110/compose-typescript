import { Column, Element, Grid, Image, Modifier, key, publicUrl } from "compose-typescript";
import { PageColumn } from "../../shared/article/article-page.ts";
import { textLink } from "../../shared/article/inline.ts";
import { SiteLink } from "../../shared/article/site-link.ts";
import { Text } from "../../shared/text.ts";
import { Corners, DocsColors, Type, Width } from "../../shared/theme.ts";

export const meta = {
  title: "Sample projects | Compose TypeScript",
  description: "Three projects made with Compose TypeScript, with pictures and their code: a social network, the website of a car maker, and the back office of two shops.",
};

interface Picture { file: string; description: string }
interface Sample { name: string; repository: string; text: string; look: string; pictures: Picture[] }

const SAMPLES: Sample[] = [
  {
    name: "Rukun", repository: "rukun",
    text: "A social network that runs as an app: feed, stories, chat, groups, events, and a marketplace, with an API of its own and made-up people.",
    look: "Look here for how a large app is divided, for realtime data, and for most of the components of Compose UI.",
    pictures: [{ file: "rukun", description: "The feed of Rukun: stories at the top, a post with a drawing of a mountain, and friends who are online on the right" }],
  },
  {
    name: "Teduh", repository: "teduh",
    text: "The website of a car maker that does not exist, in English and Indonesian, exported to HTML.",
    look: "Look here for a design of its own on Basic components, for pictures and a film that load well, and for forms in several steps.",
    pictures: [{ file: "teduh", description: "The first page of Teduh: a yellow car under a bridge in heavy rain, and the words “Shelter that moves.”" }],
  },
  {
    name: "Two shops", repository: "two-shops",
    text: "The back office of a coffee roastery and a plant nursery. It needs no server.",
    look: "Look here for themes: every page takes the look of the shop that is open, and none of them knows about it. Also for tables, charts, and QR codes.",
    pictures: [
      { file: "two-shops-coffee", description: "Sales of the coffee roastery in blue: bars for each day, with a line for the year before" },
      { file: "two-shops-plants", description: "Orders of the plant nursery in green: a table with filters, and a state for each order" },
    ],
  },
];

const SamplesPage = () => {
  PageColumn({ title: "Sample projects", description: "Three projects that are larger than an example on a page. Everything in them is made up. Each can be started with one command of Docker; its README says how." }, () => {
    Column({ modifier: Modifier.fillMaxWidth().widthIn({ max: Width.home }).css({ gap: "64px" }).xl((m) => m.padding({ right: 40 })), horizontalAlignment: "stretch" }, () => {
      for (const sample of SAMPLES) key(sample.repository, () => SampleProject(sample));
      Element("p", { modifier: Modifier.margin(0) }, () => {
        SiteLink({ href: "/gallery", modifier: textLink }, () => Text("Projects of other people are in the gallery", { as: "span", style: Type.body }));
      });
    });
  });
};
export default SamplesPage;

const SampleProject = ({ name, repository, text, look, pictures }: Sample) => {
  Element("section", { attrs: { "aria-labelledby": repository }, modifier: Modifier.fillMaxWidth() }, () => {
    Element("h2", { attrs: { id: repository }, modifier: Modifier.margin(0) }, () => Text(name, { as: "span", style: Type.section }));
    for (const line of [text, look]) key(line, () => Text(line, { as: "p", style: Type.body, modifier: Modifier.widthIn({ max: Width.measure }).padding({ top: 8 }) }));
    Element("p", { modifier: Modifier.margin({ top: 12, bottom: 20 }) }, () => {
      SiteLink({ href: `https://github.com/ahmadnathanfirdaus/${repository}`, modifier: textLink }, () => Text(`The code of ${name} on GitHub`, { as: "span", style: Type.body }));
    });
    Grid({ columns: { base: 1, lg: pictures.length }, gap: 16 }, () => {
      for (const { file, description } of pictures) key(file, () => {
        Image({
          src: publicUrl(`/samples/projects/${file}.webp`), contentDescription: description, width: 1280, height: 800,
          modifier: Modifier.fillMaxWidth().widthIn({ max: pictures.length > 1 ? "none" : Width.figure }).height("auto").border(1, DocsColors.line).borderRadius(Corners.small),
        });
      });
    });
  });
};
