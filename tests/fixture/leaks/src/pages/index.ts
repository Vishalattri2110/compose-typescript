import { type PageProps } from "compose-typescript";
import { Text } from "compose-typescript/ui";
import { createClient, type Client } from "../db/client.ts";
import contract from "../server/contract.pdf";

export const rendering = "server";
/* The page shows this one, so it stays. */
const shown = { title: "STAYS-title" };
const db: Client = createClient("postgres://LEAK-password@db/shop");
const cache = new Map<string, number[]>([["LEAK-cache", []]]), used = "STAYS-used";
function remember(rows: number[]) { cache.set("LEAK-helper", rows); return rows; }

export const load = async () => ({ rows: remember(await db.all()), contract: contract.length, note: "LEAK-load" });

const HomePage = ({ data }: PageProps<typeof load>) => {
  Text(`${shown.title} ${used} ${data.rows.length}`, { as: "h1" });
};
export default HomePage;
