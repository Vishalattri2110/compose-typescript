import { notFound } from "compose-typescript";
import { apiRoute } from "compose-typescript/server";

export default apiRoute({ get: ({ params }) => (params.id === "1" ? { id: params.id } : notFound()), delete: () => undefined }, { crossSite: true });
