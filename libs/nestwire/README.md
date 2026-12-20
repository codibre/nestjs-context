# nestwire

Compile-time DI validation for NestJS modules. nestwire reads how your modules
are declared and reports — in your editor, at compile time — the wiring errors
that NestJS would otherwise throw at bootstrap, with a local message pointing at
the exact provider and dependency.

> **Status: pre-release — design in progress.** Runtime behavior stays with
> NestJS (which already validates at bootstrap); nestwire mirrors those errors
> at compile time, per module, instead of at app start.

## What it does

For each module, the tokens its providers may consume are the module's own
providers plus the effective exports of the modules it imports — following
re-exports recursively. Any dependency outside that set is reported.

A parameter whose type is erased at runtime — a bare interface, an object
literal, a primitive, `any` — produces no injection token, so NestJS cannot
bootstrap it; nestwire reports it at compile time instead of letting it fail at
startup. The type checker tells classes from interfaces automatically, so there
is no manual ignore list to maintain.

Resolution follows NestJS itself: a parameter resolves via its class type or an
explicit `@Inject(token)`; string/symbol tokens match by value; classes match by
identity. `@Optional()` dependencies are never reported.

## Declaring modules

nestwire validates three declaration styles. Use the one that matches how the
module is built — the resolution engine is shared, so tokens and classes behave
identically across all three.

### `@Module` — static modules

The NestJS default, and the right choice for any module whose providers,
imports, and exports are fixed at declaration time.

```ts
@Module({
	imports: [DatabaseModule],
	providers: [UserService, OrderService],
	exports: [UserService],
})
export class UserModule {}
```

**What it catches.** Every provider dependency must be resolvable from the
module's own providers or its imports' exports. `OrderService` injects
`UserService`, which is provided — fine. Remove `UserService` and nestwire flags
it at the constructor, before you ever run the app:

```ts
@Module({ providers: [OrderService] }) // OrderService injects UserService
export class UserModule {}
// nestwire: dependency 'UserService' required by 'OrderService' is not provided.
// NestJS throws the same wiring error at bootstrap — "Nest can't resolve
// dependencies of the OrderService" — but only after a full app start.
```

### `dynModule` — dynamic modules (`forRoot`)

For modules built at runtime: the `forRoot` / `forRootAsync` pattern and
anything else that produces a `DynamicModule`. `dynModule` types the spec so its
export surface is visible to the plugin. **Don't reach for `@Module` here** — a
dynamic module has no decorator to read.

Two rules:

- **`forRoot` must not have an explicit return type.** Annotating it
  `: DynamicModule` erases the type-level export surface the plugin reads.
- **The spec carries a `module` field** — the class the dynamic module belongs
  to. Its value is irrelevant to nestwire; it only makes the result a module
  reference Nest accepts in another module's `imports`.

```ts
export const CACHE = 'CACHE';

export class CacheModule {
	// No return-type annotation — the export surface must survive.
	static forRoot() {
		return dynModule({
			module: CacheModule,
			providers: [{ provide: CACHE, useClass: CacheService }],
			exports: [CACHE],
		});
	}
}

@Module({
	imports: [CacheModule.forRoot()],
	providers: [ReportService], // ReportService injects CACHE via @Inject(CACHE)
})
export class AppModule {}
```

**What it catches.** The plugin reads the `forRoot` module's flattened export
surface — classes and tokens alike — so consumers resolve exactly what Nest
would. That rules out errors in both directions: wiring Nest would reject at
startup is flagged here, and (unlike a decorator-only analysis) a correctly
wired `forRoot` is **not** falsely flagged.

### `convertModule` — third-party modules

For modules that know nothing about nestwire — typically a third-party `@Module`
shipped as compiled JavaScript, with no source to analyze. `convertModule`
re-types the module as exporting exactly the symbols you list — classes and
token literal types alike — and the plugin validates every consumer against
that contract.

```ts
export const CACHE = 'CACHE';

// Re-typed as exporting exactly these symbols. The list is trusted: it is
// the contract the plugin validates consumers against.
const CacheModule = convertModule<[typeof CACHE, MailerService]>(
	ThirdPartyCacheModule,
);

@Module({
	imports: [CacheModule],
	providers: [ReportService], // ReportService injects @Inject(CACHE)
})
export class AppModule {}
```

**What it catches.** The same DI validation, for a module nestwire cannot read.
The export list is declared by hand, so the plugin trusts it — declare what the
module really exports and consumers are checked against reality: inject
something the contract omits and you get the compile-time error here that Nest
would throw at bootstrap (*"Nest can't resolve dependencies…"*), with the same
provider and the same token. This is the explicit-contract seam — prefer
`dynModule`, which infers the surface from the spec, for modules you own.

## Surfaces

| Entry point       | What it is                                                                        |
| ----------------- | --------------------------------------------------------------------------------- |
| `nestwire`        | `dynModule` + `convertModule` + the analyzer (reads `@Module`, classifies params) |
| `nestwire/plugin` | tsserver plugin — DI diagnostics in the editor                                    |

The analyzer picks its TypeScript flavor from the version installed in the
analyzed project (`projectDir`). The plugin runs on the traditional (TypeScript 6)
tsserver; type-aware analysis on the TypeScript 7 native toolchain is in
progress.

Enable the plugin in `tsconfig.json`:

```json
{
	"compilerOptions": {
		"plugins": [{ "name": "nestwire/plugin" }]
	}
}
```

## Testing

- `pnpm run test` — typecheck + jest (analyzer cross-version on TS 5/6, plugin diagnostics, NestJS bootstrap parity, contract + dynModule types)
- `pnpm run test:e2e` — a real tsserver loads the plugin (npm / pnpm / yarn)
- `pnpm run test:e2e:ts7` — the analyzer against a real TS 7 project (npm / pnpm / yarn)
