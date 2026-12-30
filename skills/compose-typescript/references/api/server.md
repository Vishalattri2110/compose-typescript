# compose-typescript/server

## Functions, classes, and constants

```text
ScriptNonce.initial(): string
apiRoute(methods: ApiMethods, options?: { crossSite?: boolean; maxBytes?: number }): ApiRoute
contentSecurityPolicy(sources?: PolicySources): Middleware
createMemorySessionStore(): SessionStore
createRateLimiter(options: { max: number; perSeconds: number }): RateLimiter
createServer(options: { api?: Record<string, unknown>; middleware?: readonly Middleware[] }): ComposeServer
createSessions(options: { store: SessionStore; maxAgeSeconds?: number; name?: string }): Sessions<T>
middleware(options?: { on?: string | readonly string[] }, run: MiddlewareHandler): Middleware
passkeyRoute(options: PasskeyOptions): ApiRoute
rateLimit(options): Middleware
rateLimit options: max: number; perSeconds: number; methods?: readonly string[]; on?: string | readonly string[]
requestValueOf(initial: () => T): RequestValue<T>
```

## Types

```text
type ApiContext: readBody: { (): Promise<unknown>; <T>(schema: BodySchema<T>): Promise<T> }; readForm: () => Promise<FormData>; params: Params; signal: AbortSignal; request: Request; cookies: Cookies; response: { status: number; headers: Headers }; get: <T>(value: RequestValue<T>) => T
type ApiContext: clientAddress: string | null
type ApiMethod = (context: ApiContext) => unknown
type ApiMethods = { readonly [M in "get" | "post" | "put" | "patch" | "delete"]?: ApiMethod }
type ApiOptions: crossSite?: boolean; maxBytes?: number
type ApiRoute: methods: ApiMethods; options: ApiOptions
type BodySchema = StandardSchema<any, T> | ((sent: unknown) => T | undefined)
type ComposeServer: hasApi: boolean
type Middleware: on: readonly string[] | null; run: MiddlewareHandler
type MiddlewareContext: path: string; kind: "page" | "api"; set: <T>(value: RequestValue<T>, next: T) => void; signal: AbortSignal; request: Request; cookies: Cookies; get: <T>(value: RequestValue<T>) => T; clientAddress: string | null
type MiddlewareHandler = (context: MiddlewareContext, next: () => Promise<Response>) => Response | Promise<Response>
type MiddlewareOptions: on?: string | readonly string[]
type PasskeyOptions: store: SessionStore; currentUser(context: ApiContext): PasskeyUser | null | Promise<PasskeyUser | null>; onSignIn(context: ApiContext, userId: string): void | Promise<void>
type PolicySources = Record<string, readonly string[]>
type RateLimitOptions: max: number; perSeconds: number
type RateLimiter: take(visitor: string | null): number
type RequestValue: initial: () => T
type ServerOptions: api?: Record<string, unknown>; middleware?: readonly Middleware[]
type SessionContext: request: Request; cookies: Cookies
type SessionOptions: store: SessionStore; maxAgeSeconds?: number; name?: string
type SessionStore: read(key: string): StoredSession | null | Promise<StoredSession | null>; write(key: string, session: StoredSession): void | Promise<void>; delete(key: string): void | Promise<void>
type Sessions: readonly middleware: Middleware; readonly current: RequestValue<T | null>; start(context: SessionContext, data: T): Promise<void>; read(context: SessionContext): Promise<T | null>; end(context: SessionContext): Promise<void>
type StoredSession: data: unknown; expiresAt: number
```

Types of options that are written out above: RateLimitMiddlewareOptions

Also here, and described in `compose-typescript/passkeys/server`: PasskeyChecks, PasskeyUser, StoredPasskey
