# nestwire

DI analysis for NestJS-style modules. It reads the real `@Module` decorators and
classifies every provider constructor parameter with the actual TypeScript type
checker.

> **Status: pre-release — design in progress.** Runtime behavior stays with
> NestJS (which already validates at bootstrap); this package only analyzes.

## What it does

For each `@Module`, the tokens its providers may consume are the module's own
providers plus the effective exports of the modules it imports — following
module re-exports (`exports: [OtherModule]`, recursively). Any dependency
outside that set is reported.

A parameter whose type is erased at runtime — a bare interface, an object
literal, a primitive, `any` — produces no injection token, so NestJS cannot
bootstrap it; nestwire reports it at compile time instead of letting it fail at
startup. The type checker tells classes from interfaces automatically, so there
is no manual ignore list to maintain. `@Optional` parameters and `@Inject`-supplied
tokens are resolved accordingly.

## Surfaces

| Entry point       | What it is                                                    |
| ----------------- | ------------------------------------------------------------- |
| `nestwire`        | Analyzer — reads `@Module` metadata and classifies parameters |
| `nestwire/plugin` | tsserver plugin — DI diagnostics in the editor                |

The analyzer picks its TypeScript flavor from the version installed in the
analyzed project (`projectDir`). The plugin runs on the traditional (TypeScript 6) tsserver; type-aware analysis on the TypeScript 7 native toolchain is in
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

- `pnpm run test` — typecheck + jest (analyzer cross-version on TS 5/6, plugin diagnostics, NestJS bootstrap parity, contract + defineModule types)
- `pnpm run test:e2e` — a real tsserver loads the plugin (npm / pnpm / yarn)
- `pnpm run test:e2e:ts7` — the analyzer against a real TS 7 project (npm / pnpm / yarn)
