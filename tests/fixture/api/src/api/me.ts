import { apiRoute } from "compose-typescript/server";
import { CurrentUser } from "../server/session.ts";

export default apiRoute({ get: ({ get }) => ({ user: get(CurrentUser) }) });
