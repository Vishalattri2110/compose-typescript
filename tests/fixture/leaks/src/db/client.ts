console.log("LEAK-client-module");
export interface Client { all(): Promise<number[]> }
export const createClient = (url: string): Client => ({ all: async () => [url.length] });
