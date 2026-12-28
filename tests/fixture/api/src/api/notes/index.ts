import { apiRoute } from "compose-typescript/server";

const notes = new Map<string, string>([["1", "first"]]);
export default apiRoute({
  get: () => [...notes.values()],
  post: async ({ readBody, response }) => {
    const { text } = await readBody((sent) => (typeof (sent as { text?: unknown })?.text === "string" ? (sent as { text: string }) : undefined));
    notes.set(String(notes.size + 1), text);
    response.status = 201;
    return { count: notes.size };
  },
});
