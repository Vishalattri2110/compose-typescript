import type { LoadContext, PageProps } from "compose-typescript";
import { Text } from "compose-typescript/ui";

export const load = ({ locale }: LoadContext) => ({ title: `Draft ${locale}`, isDraft: locale === "id" });
export const meta = ({ data }: PageProps<typeof load>) => ({ title: data.title, noindex: data.isDraft });

const DraftPage = ({ data }: PageProps<typeof load>) => Text(data.title, { as: "h1" });
export default DraftPage;
