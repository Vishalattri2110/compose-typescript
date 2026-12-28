# compose-typescript/server

## Functions, classes, and constants

```text
apiRoute(methods: ApiMethods, options?: { crossSite?: boolean; maxBytes?: number }): ApiRoute
createServer(options: { api?: Record<string, unknown>; middleware?: readonly Middleware[] }): ComposeServer
middleware(options?: { on?: string | readonly string[] }, run: MiddlewareHandler): Middleware
requestValueOf(initial: () => T): RequestValue<T>
```

## Types

```text
type ApiContext: readBody: { (): Promise<unknown>; <T>(schema: BodySchema<T>): Promise<T> }; params: Params; signal: AbortSignal; request: Request; cookies: Cookies; response: { status: number; headers: Headers }; get: <T>(value: RequestValue<T>) => T
type ApiMethod = (context: ApiContext) => unknown
type ApiMethods = { readonly [M in "get" | "post" | "put" | "patch" | "delete"]?: ApiMethod }
type ApiOptions: crossSite?: boolean; maxBytes?: number
type ApiRoute: methods: ApiMethods; options: ApiOptions
type BodySchema = StandardSchema<any, T> | ((sent: unknown) => T | undefined)
type Middleware: on: readonly string[] | null; run: MiddlewareHandler
type MiddlewareContext: path: string; kind: "page" | "api"; set: <T>(value: RequestValue<T>, next: T) => void; signal: AbortSignal; request: Request; cookies: Cookies; get: <T>(value: RequestValue<T>) => T
type MiddlewareHandler = (context: MiddlewareContext, next: () => Promise<Response>) => Response | Promise<Response>
type MiddlewareOptions: on?: string | readonly string[]
type RequestValue: initial: () => T
type ServerOptions: api?: Record<string, unknown>; middleware?: readonly Middleware[]
```
