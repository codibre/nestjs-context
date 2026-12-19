# nestjs-type-di

Type-only, compile-time validation of DI completeness for a **declared** NestJS-style module discipline.

> **Status: v0.** This package validates one explicitly declared style. It does
> not work in general and does not try to. Runtime behavior stays with NestJS
> (which already validates at bootstrap); everything here happens in the type
> system. The natural evolution after the typing stabilizes is a build-time
> transformer (see [Roadmap](#roadmap)).

## What it does

`defineModule` validates at compile time that **every constructor parameter of
every declared provider** is resolvable:

- provided in the same module, or
- exported (directly or through re-exports, **recursively**) by an imported module.

It also rejects **phantom exports**: every `exports` element must be a token the
module itself provides (a bare class in `providers`, or a descriptor's `provide`).
Other modules' providers travel exclusively through whole-module `reexports` —
NestJS itself throws `UnknownExportException` at boot otherwise.

```ts
import { defineModule } from 'nestjs-type-di'

abstract class DbClient {}
class PgClient extends DbClient {}

class Repo {
  constructor(
    private db: DbClient,
    private clock: Clock,
  ) {}
}

// ❌ compile error: DbClient and Clock are not provided or imported
defineModule({ providers: [Repo] })
//   → __ERRO_v0_dependencias_ausentes: Clock | DbClient

// ✅ compiles
const core = defineModule({ providers: [PgClient, SystemClock], exports: [PgClient, SystemClock] })
defineModule({ providers: [Repo], imports: [core] })
```

## Supported style — the v0 discipline

1. **Tokens are classes or abstract classes.** There is no `inject` string token
   and no decorator reading; the class itself is the token.
2. **`exports` must be declared explicitly.** The type system cannot derive what
   a module exports out of nothing — the `exports: [...]` array is that
   declaration.
3. **`exports` may only reference tokens the module provides.** A bare class in
   `providers` is its own token; a descriptor contributes its `provide` token.
   Exporting an implementation class, a base type of a provided subclass, or a
   provider that only comes from an imported module is a compile error — those
   providers are exposed exclusively through whole-module `reexports`.
4. **`reexports` are expanded recursively.** A module that re-exports other
   modules surfaces their effective exports to whoever imports it, at any depth
   (diamond-shaped re-exports are deduplicated per path).
5. **`useFactory` providers** (`{ provide, useFactory, inject }`) are validated
   like constructors: every `inject` entry must be resolvable, and `inject[i]`
   is positionally matched against `useFactory`'s i-th parameter.

## Supported provider shapes

`providers` accepts the NestJS provider shapes, type-only (tokens are classes):

| Shape | Validation |
| --- | --- |
| `Repo` (bare class) | the constructor is validated |
| `{ provide, useClass: Impl }` | `Impl`'s constructor is validated; its instance is available under the token |
| `{ provide, useValue: v }` | **not validated** — a literal value has no dependencies; the token becomes available |
| `{ provide, useExisting: Target }` | `Target` must be resolvable in the module; the token is aliased to it |
| `{ provide, useFactory, inject }` | `inject` validated like constructor params + positional match against the factory |

```ts
defineModule({
  providers: [
    SystemClock,
    { provide: DbClient, useClass: PgClient }, // PgClient's ctor validated
    { provide: Config, useValue: loadConfig() }, // accepted, not checked
    { provide: RepoAlias, useExisting: Repo }, // Repo must be resolvable
    { provide: Repo, useFactory: makeRepo, inject: [DbClient, Clock] },
  ],
})
```

Async factories (`useFactory: async (...) => ...`) are covered by the same
`inject` validation. `forwardRef`, `@Global()` and `@Optional()` are outside
the v0 discipline (see Limitations).

## Ignored constructor parameters

Constructor parameters whose type cannot serve as an injection symbol are
**ignored** — the checker never reports errors that cannot be resolved:

- **Automatically** (structurally detectable): `any`, `unknown`, primitives,
  arrays/tuples, functions.
- **Declared** (required for everything else): TypeScript cannot distinguish an
  interface from a class instance type (structural typing), so interfaces,
  plain object types and built-in generics (`Map`, `Set`, `Promise`, ...) must
  be declared in `TypeDiIgnored`:

```ts
declare module 'nestjs-type-di' {
  interface TypeDiIgnored {
    appConfig: AppConfig
    retryOptions: RetryOptions
    stringCache: Map<string, string>
  }
}
```

An undeclared interface used as a constructor parameter type **will** be
reported as a missing dependency — declaring it is part of the discipline.

## importaArray + forRoot

`importaArray(...classes)` declares the classes a module group must collectively
export; `forRoot(modules, requires)` then only compiles when the **effective
exports** (including recursive re-exports) of the given modules cover every
requirement — closing the dependency declaration cycle at the composition root.

```ts
const needs = importaArray(Clock, DbClient)

forRoot([infra], needs) // ✅ infra re-exports a module that exports Clock/DbClient providers
forRoot([dbMod], importaArray(Logger)) // ❌ __ERRO_v0_requisitos_nao_exportados: Logger
```

## Error channels

| Channel | Meaning |
| --- | --- |
| `__ERRO_v0_dependencias_ausentes` | a provider's constructor parameter (or a `useFactory` `inject` entry) is not resolvable in the module |
| `__ERRO_v0_exports_nao_provididos` | an `exports` element that is not a token the module provides (phantom export) |
| `__ERRO_v0_requisitos_nao_exportados` | `forRoot` requirements not covered by the modules' effective exports |
| `FactoryInjectLongerThanParams` | a `useFactory` declares more `inject` entries than parameters |

## Limitations (v0)

- **Structural collisions**: TS classes are structural — two distinct classes
  with identical shapes are interchangeable to the checker. Give injectable
  classes distinguishable members (or a brand).
- **Plain `imports` are not transitive** (NestJS semantics): only `reexports`
  chains are expanded recursively.
- **Union-typed constructor parameters** are checked as a whole (the whole
  union must be resolvable or ignored).
- **Deep re-export chains** may hit TypeScript's instantiation depth limit.
- **Decorator arguments are not readable by the type system** — decorators
  leave no type-level trace (verified: TS also forbids decorators from changing
  the class type via their return value, error TS1270). Typed `static` fields
  are the bridge; a transformer is the automation (below).
- No runtime validation — by design; NestJS already does that.

## Roadmap

- Build-time transformer that reads `@Module({ providers, exports, imports })`
  decorator arguments and synthesizes the typed declarations — the only way to
  "read decorators" into the type world. Precedent in this monorepo:
  `nestjs-decorators-stripper` (a TS transformer that manipulates decorators).

## Testing

`pnpm run typecheck` compiles `test/types/`: positive cases must compile clean;
negative cases use `@ts-expect-error` (an unused directive fails the check).
Type-level assertions use `Expect<Equal<...>>`.
