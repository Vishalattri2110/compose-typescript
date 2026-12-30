import { Text } from "compose-typescript/ui";

export const rendering = "server";
export const cacheControl = "public, max-age=60";

const LivePage = () => Text("Live", { as: "h1" });
export default LivePage;
