import { Column, Element, Grid, Image, Modifier, key, publicUrl } from "compose-typescript";
import { PageColumn } from "../../shared/article/article-page.ts";
import { textLink } from "../../shared/article/inline.ts";
import { SiteLink } from "../../shared/article/site-link.ts";
import { Text } from "../../shared/text.ts";
import { Corners, DocsColors, Type, Width } from "../../shared/theme.ts";
import { GALLERY, type GalleryProject } from "../gallery.ts";

export const meta = {
  title: "Gallery | Compose TypeScript",
  description: "Websites and apps that people have made with Compose TypeScript, and how to add yours.",
};

const FORM = "https://github.com/ahmadnathanfirdaus/compose-typescript/issues/new?template=project.yml";

const GalleryPage = () => {
  PageColumn({ title: "Gallery", description: "Websites and apps that people have made with Compose TypeScript." }, () => {
    Column({ modifier: Modifier.fillMaxWidth().widthIn({ max: Width.home }).css({ gap: "40px" }).xl((m) => m.padding({ right: 40 })), horizontalAlignment: "stretch" }, () => {
      if (GALLERY.length) {
        Grid({ columns: { base: 1, md: 2 }, gap: 32 }, () => {
          for (const project of GALLERY) key(project.link, () => Project(project));
        });
      } else Text("Nobody has added a project yet. Yours can be the first one.", { as: "p", style: Type.body });
      Element("section", { attrs: { "aria-labelledby": "add" }, modifier: Modifier.fillMaxWidth() }, () => {
        Element("h2", { attrs: { id: "add" }, modifier: Modifier.margin(0) }, () => Text("Add yours", { as: "span", style: Type.section }));
        const paragraph = Modifier.widthIn({ max: Width.measure }).padding({ top: 8 });
        Text("It has to run, use the framework, and be yours to show. It does not have to be finished or large. The form asks for a link, one sentence, and a picture.", { as: "p", style: Type.body, modifier: paragraph });
        Element("p", { modifier: Modifier.margin({ top: 12 }) }, () => {
          SiteLink({ href: FORM, modifier: textLink }, () => Text("Open the form on GitHub", { as: "span", style: Type.body }));
        });
        Element("p", { modifier: Modifier.margin({ top: 12 }) }, () => {
          SiteLink({ href: "/samples", modifier: textLink }, () => Text("Look at our own sample projects", { as: "span", style: Type.body }));
        });
      });
    });
  });
};
export default GalleryPage;

const Project = ({ name, text, link, author, source, picture, pictureDescription }: GalleryProject) => {
  Element("article", { modifier: Modifier.fillMaxWidth() }, () => {
    Image({
      src: publicUrl(`/gallery/${picture}.webp`), contentDescription: pictureDescription, width: 1280, height: 800,
      modifier: Modifier.fillMaxWidth().height("auto").border(1, DocsColors.line).borderRadius(Corners.small),
    });
    Element("h2", { modifier: Modifier.margin({ top: 12 }) }, () => {
      SiteLink({ href: link, modifier: textLink }, () => Text(name, { as: "span", style: Type.section }));
    });
    Text(`${text} Made by ${author}.`, { as: "p", style: Type.body, modifier: Modifier.padding({ top: 4 }) });
    if (source) {
      Element("p", { modifier: Modifier.margin({ top: 8 }) }, () => {
        SiteLink({ href: source, modifier: textLink }, () => Text(`The code of ${name}`, { as: "span", style: Type.body }));
      });
    }
  });
};
