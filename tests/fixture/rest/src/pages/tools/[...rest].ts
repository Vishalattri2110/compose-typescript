import type { PageProps } from "compose-typescript";
import { Text } from "compose-typescript/ui";

export const rendering = "browser";

const ToolPage = ({ params }: PageProps) => Text(`Tool ${params.rest}`, { as: "h1" });
export default ToolPage;
