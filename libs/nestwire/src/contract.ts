import type { DynamicModule, ForwardReference, Type } from '@nestjs/common';
import type { DynModule } from './dyn-module';

/**
 * The contract mechanism — how a module from a package that knows nothing about
 * nestwire enters our scheme.
 *
 * `convertModule` takes a NestJS module — typically a third-party `@Module`
 * shipped as compiled JS without source we can analyze — and re-types it as a
 * `DynModule` exporting exactly the symbols you list. The value at runtime is
 * untouched: Nest bootstraps the very same module. The whole point is at the
 * type level, where the plugin reads the declared export surface instead of
 * opaque compiled metadata.
 *
 * This is the explicit-contract seam. It asks you to declare what the module
 * exports, which is why `dynModule` — which infers the surface from the spec —
 * is the preferred path for modules you own. Reach for `convertModule` to adapt
 * existing modules from the node ecosystem.
 *
 * ```ts
 * // the third-party module, re-typed as exporting exactly these symbols
 * const MailerModule = convertModule<[MailerService, LoggerService]>(
 *   ThirdPartyMailerModule,
 * );
 * ```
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
 * Re-types a NestJS module as a `DynModule` whose export surface is exactly
 * `T[number]` — the symbols you list.
 *
 * Identity at runtime; the transformation is type-level only, which is the only
 * level the plugin sees. The result keeps the `DynamicModule` shape, so it stays
 * a valid module reference usable in another module's `imports` just like the
 * original.
 *
 * @param module the module to convert — any shape NestJS accepts as a module,
 *   ours or a third party's
 * @returns the same value, typed as a DynModule exporting `T[number]`
 */
export function convertModule<const T extends readonly unknown[]>(
	module: NestModuleRef,
): DynamicModule & DynModule<T[number]> {
	return module as unknown as DynamicModule & DynModule<T[number]>;
}
