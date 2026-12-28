import type { PageProps, ServerLoadContext } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { CurrentUser } from "../../server/session.ts";

export const rendering = "server";
export const load = ({ get }: ServerLoadContext) => ({ user: get(CurrentUser) });

const AccountPage = ({ data }: PageProps<typeof load>) => Text(`Account of ${data.user}`, { as: "h1" });
export default AccountPage;
