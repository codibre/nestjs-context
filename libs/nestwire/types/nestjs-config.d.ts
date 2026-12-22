/**
 * nestwire's type-level shadow of `@nestjs/config` — opt-in, types-only.
 *
 * The engine (tsserver plugin, `nestwire` CLI, `nest build` plugin) reads each
 * module's export surface off TYPES, so a compiled third-party module is
 * invisible to it: injecting `ConfigService` looks unsatisfied even when the
 * app registers `ConfigModule.forRoot({ isGlobal: true })`. This shadow makes
 * that surface visible without touching runtime code.
 *
 * Opt-in (two `paths` entries — types-only, Node still resolves the real
 * package at runtime):
 *
 * ```jsonc
 * // tsconfig.json
 * {
 *   "compilerOptions": {
 *     "paths": {
 *       "@nestjs/config": ["./node_modules/nestwire/types/nestjs-config"],
 *       "@nestjs/config/real": ["./node_modules/@nestjs/config"]
 *     }
 *   }
 * }
 * ```
 *
 * How it works: `export *` re-exports the REAL surface — `ConfigService` and
 * friends keep full fidelity, because an explicit export always shadows the
 * star re-export — and only `ConfigModule` is re-typed: `forRoot` also carries
 * the `DynModule` brand (the same phantom `dynModule`/`convertModule` stamp,
 * read intrinsically by the engine). With `isGlobal: true` the promoted
 * exports become available in every module, mirroring Nest's global modules.
 *
 * Version note: the shadow tracks the `@nestjs/config` major it ships for
 * (currently 12.x, where `forRoot` is async). The brand rides an INTERSECTION
 * on the `Promise` (`Promise<DynamicModule> & NestwireDynModule<…>`) so it
 * stays at the top level of the call type — a union inside the `Promise`
 * generic would hide it from a synchronous read. A future major that changes
 * the surface (statics, option names) needs a shadow update.
 */
export * from '@nestjs/config/real';

import { DynamicModule } from '@nestjs/common';
import { ConfigModuleOptions, ConfigService } from '@nestjs/config/real';
import { ConfigModule as RealConfigModule } from '@nestjs/config/real';

/**
 * Phantom brand carrying a module's export surface — the same named property
 * `dynModule`/`convertModule` stamp (`__nestwireExports__`) and the engine
 * reads via `checker.getTypeAtLocation(...).getProperty(...)`. Never present
 * at runtime; type-only, exactly like the symbol it replaces. It extends
 * `DynamicModule` so the branded result stays assignable everywhere a
 * `DynamicModule` (or a `Promise<DynamicModule>`, for async `forRoot`) is
 * expected — a bare phantom would fail those positions.
 */
export interface NestwireDynModule<TExports> extends DynamicModule {
	readonly __nestwireExports__: TExports;
}

export declare class ConfigModule extends RealConfigModule {
	/**
	 * Same options as the real `forRoot`; the return additionally carries the
	 * export brand. Do NOT annotate the call result as `DynamicModule` — an
	 * explicit annotation erases the brand, exactly like the `dynModule`
	 * caveat (the type-level contract is the point).
	 */
	static forRoot(
		options?: ConfigModuleOptions,
	): Promise<DynamicModule> & NestwireDynModule<ConfigService>;
}
