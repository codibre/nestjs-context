# nestwire

nestwire turns NestJS bootstrap errors into compile-time errors.

The wiring that would make `NestFactory.create` fail — a dependency no module
provides, a constructor parameter whose type NestJS erases at runtime — is
reported as you type, per module, instead of when you start the app. A language
server plugin ships with the package, so the same errors also appear in your IDE.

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

## Limitations

- `@Global()` modules are not supported yet.
