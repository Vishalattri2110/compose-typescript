import { notFound, type LoadContext, type PageProps } from "compose-typescript";
import { Text } from "compose-typescript/ui";

const TITLES: Record<string, string> = { intro: "Introduction", "guides/first steps": "First steps", "guides/deep/er": "Deeper" };

export const staticPaths = () => Object.keys(TITLES).map((slug) => ({ slug }));
export const load = ({ params, locale }: LoadContext) => (params.slug in TITLES ? { title: `${TITLES[params.slug]} (${locale})` } : notFound());
export const meta = ({ data }: PageProps<typeof load>) => ({ title: data.title });

const DocPage = ({ params, data }: PageProps<typeof load>) => {
  Text(data.title, { as: "h1" });
  Text(`slug ${params.slug}`);
};
export default DocPage;
