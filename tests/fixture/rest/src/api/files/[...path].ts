import { apiRoute } from "compose-typescript/server";

export default apiRoute({ get: ({ params }) => params });
