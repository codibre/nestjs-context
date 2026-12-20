import type { DynamicModule, ForwardReference, Type } from '@nestjs/common';

/**
 * The contract mechanism — how a module from a package that knows nothing about
 * nestwire enters our scheme.
 *
 * `convertModule` takes a NestJS module — typically a third-party `@Module`
 * shipped as compiled JS without source we can analyze — and re-types it as `T`,
 * the contract we declare for it. The value at runtime is untouched: Nest
 * bootstraps the very same module. The whole point is at the type level, where
 * the analyzer sees `T` (the contract) instead of opaque compiled metadata.
 *
 * This is the base mechanism only: it establishes the seam. The `@nestwire/*`
 * packages that may follow are thin layers on top — each publishes a contract
 * for a given third-party module, and consumers apply them here.
 *
 * ```ts
 * // declared by us (or by a future @nestwire/<pkg>) for a third-party module
 * interface MailerContract {
 * 	providers: [MailerService];
 * }
 *
 * // the third-party module, re-typed as the contract we declared
 * const MailerModule = convertModule<MailerContract>(ThirdPartyMailerModule);
 * ```
 *
 * The contract is a plain type: `convertModule` neither enforces nor infers it,
 * it only re-types. Checking that a real module actually satisfies its contract
 * is a separate concern — the analyzer consumes contracts, it does not mint them.
 */

/**
 * Every shape NestJS accepts wherever a module is expected — the element type of
 * `ModuleMetadata['imports']`: a `@Module` class, a dynamic module, a promise of
 * one (`forRootAsync`), or a `forwardRef`. Taken from `@nestjs/common` itself
 * (a peer dependency — a NestJS project always has it) rather than restated, so
 * it tracks whatever Nest accepts.
 *
 * `unknown` stands in for the `any` Nest uses on the class form: it accepts the
 * same values while keeping the parameter honest about what it does not know.
 */
export type NestModuleRef =
	| Type<unknown>
	| DynamicModule
	| Promise<DynamicModule>
	| ForwardReference<unknown>;

/**
 * Re-types a NestJS module as the contract `T`.
 *
 * Identity at runtime; the transformation happens at the type level, which is
 * the only level the analyzer sees.
 *
 * @param module the module to convert — any shape NestJS accepts as a module,
 *   ours or a third party's
 * @returns the same value, typed as `T`
 */
export function convertModule<T>(module: NestModuleRef): T {
	return module as unknown as T;
}
