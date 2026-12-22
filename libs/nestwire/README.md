# nestwire

nestwire turns NestJS bootstrap errors into compile-time errors.

The wiring that would make `NestFactory.create` fail — a dependency no module
provides, a constructor parameter whose type NestJS erases at runtime — is
reported as you type, per module, instead of when you start the app. The same
engine backs every surface below: the IDE plugin, the recommended `nest build`
plugin, and a standalone CLI for plain-`tsc` pipelines and CI.

## Usage

### `@Module`

```ts
@Module({
	imports: [DatabaseModule],
	providers: [UserService, OrderService],
	exports: [UserService],
})
export class UserModule {}
```

Drop `UserService` and the failure surfaces at compile time:

```ts
@Module({ providers: [OrderService] }) // OrderService injects UserService
export class UserModule {}
// nestwire: dependency 'UserService' required by 'OrderService' is not
// provided. Add it to this module providers, or import a module that exports it.
```

### `dynModule`

For dynamic modules — `forRoot` / `forRootAsync`. Do not annotate `forRoot`
with a return type; the declared export surface must survive.

```ts
export const CACHE = 'CACHE';

export class CacheModule {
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
	providers: [ReportService], // injects CACHE via @Inject(CACHE)
})
export class AppModule {}
```

### `convertModule`

For modules you cannot analyze — a third-party `@Module` shipped as compiled
JavaScript, with no source. Declare the export contract, and consumers are
validated against it:

```ts
const MailerModule = convertModule<[MailerService]>(ThirdPartyMailerModule);

@Module({
	imports: [MailerModule],
	providers: [NewsletterService], // injects MailerService
})
export class AppModule {}
```

The list is trusted — declare what the module really exports. Omit a token a
consumer injects and you get the error Nest would throw at bootstrap, at
compile time.

### `registerGlobal`

For tokens that resolve everywhere but that no module you can analyze provides —
a compiled global module, a provider registered through a mechanism nestwire
cannot read. `registerGlobal` declares them available in every module. It is a
no-op at runtime; the engine reads the call sites statically:

```ts
import { registerGlobal } from 'nestwire';

registerGlobal([LegacyMetrics]);

@Module({ providers: [ReportService] }) // ReportService injects LegacyMetrics
export class AppModule {}
```

### Global modules and the `@nestjs/config` shadow

nestwire promotes a global module's exports to every module — a source
`@Global()` class, or a `forRoot({ isGlobal: true })` call whose exports are
visible. `@nestjs/config` is compiled, so its surface is invisible by default;
the type-level shadow makes it visible without touching runtime code. Opt in
with two `paths` entries (types-only — Node still resolves the real package):

```jsonc
{
	"compilerOptions": {
		"paths": {
			"@nestjs/config": ["./node_modules/nestwire/types/nestjs-config"],
			"@nestjs/config/real": ["./node_modules/@nestjs/config"]
		}
	}
}
```

`ConfigModule.forRoot` then carries the export brand, and `isGlobal: true`
makes `ConfigService` resolve in every module — the same verdict Nest reaches
at bootstrap:

```ts
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true })] })
export class AppModule {}

@Module({ providers: [FeatureService] }) // injects ConfigService, no imports
export class FeatureModule {}
```

The shadow tracks the `@nestjs/config` major it ships for; update it when a
major changes the surface. For a compiled global with no shadow, use
`registerGlobal`.

## IDE setup

Add the plugin to your project's `tsconfig.json`:

```json
{
	"compilerOptions": {
		"plugins": [{ "name": "nestwire/plugin" }]
	}
}
```

## `nest build`

**Recommended for NestJS projects.** `nest build` does not load tsserver
plugins either — enable the Nest CLI compiler plugin instead, in
`nest-cli.json`:

```json
{
	"compilerOptions": {
		"plugins": [{ "name": "nestwire" }]
	}
}
```

`nest build` / `nest start` then fail on the wiring Nest would fail on at
bootstrap, reported through Nest's own diagnostics channel — same engine, same
verdict as the editor:

```
src/app.module.ts:5:14 - error TS6130: nestwire: dependency 'Clock' required by 'Repo' is not provided. Add it to this module providers, or import a module that exports it.

5  constructor(private clock: Clock) {}
               ~~~~~~~~~~~~~~~~~~~~

Found 1 error(s).
```

Supported on the default `tsc` builder; the `webpack`/`swc`/`rspack` builders
wire plugins differently and are not covered yet.

## Build-time check (CLI)

For pipelines that compile with plain `tsc` — or builders the `nest build`
plugin does not cover yet — the same engine ships as a standalone CLI that
runs over your `tsconfig.json`, so builds and CI fail too:

```json
{
	"scripts": {
		"check:di": "nestwire"
	}
}
```

```bash
npx nestwire                         # checks ./tsconfig.json
npx nestwire apps/api                # a project directory
npx nestwire apps/api/tsconfig.json  # or a tsconfig file directly
```

It prints one tsc-style line per error and exits non-zero:

```
src/app.module.ts(9,16): error TS6130: nestwire: dependency 'UserService' required by 'OrderService' is not provided. Add it to this module providers, or import a module that exports it.

nestwire: 1 DI error(s) found.
```

Exit codes: `0` clean · `1` DI errors found · `2` usage or environment error.

## Limitations

- Global modules on compiled code are not detected automatically: nestwire
  promotes source `@Global()` classes and `forRoot({ isGlobal: true })` calls,
  but a compiled global's tokens must be declared with `registerGlobal`.
- The CLI check requires TypeScript <= 6 in the checked project: TypeScript 7
  (tsgo) does not yet expose the checker API the DI engine uses.
