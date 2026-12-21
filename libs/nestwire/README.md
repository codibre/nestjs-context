# nestwire

nestwire turns NestJS bootstrap errors into compile-time errors.

The wiring that would make `NestFactory.create` fail — a dependency no module
provides, a constructor parameter whose type NestJS erases at runtime — is
reported as you type, per module, instead of when you start the app. A language
server plugin ships with the package, so the same errors also appear in your
IDE, and a CLI runs them over your `tsconfig.json` so builds and CI fail too.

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

## IDE setup

Add the plugin to your project's `tsconfig.json`:

```json
{
	"compilerOptions": {
		"plugins": [{ "name": "nestwire/plugin" }]
	}
}
```

## Build-time check (CLI)

tsserver plugins only run inside the editor's language service — the `tsc` CLI
ignores `compilerOptions.plugins`, by TypeScript's design. To fail builds and
CI when the wiring is broken, run the bundled checker:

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

- `@Global()` modules are not supported yet.
- The CLI check requires TypeScript <= 6 in the checked project: TypeScript 7
  (tsgo) does not yet expose the checker API the DI engine uses.
