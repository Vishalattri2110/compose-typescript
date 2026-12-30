import { rememberRoute, type PageProps, type ServerLoadContext, type SitemapPaths } from "compose-typescript";
import { Text } from "compose-typescript/ui";

export const rendering = "server";
export const load = ({ params }: ServerLoadContext) => ({ parts: params.path.split("/").length });
export const sitemap: SitemapPaths = () => [{ params: { path: "2026/may/a%b.txt" }, lastModified: "2026-12-30" }];

const FilePage = ({ params, data }: PageProps<typeof load>) => {
  Text(`File ${params.path}`, { as: "h1" });
  Text(`${data.parts} parts, route ${rememberRoute().route!.pattern}`);
};
export default FilePage;
