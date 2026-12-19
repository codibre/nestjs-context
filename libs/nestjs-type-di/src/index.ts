/**
 * nestjs-type-di — v0
 *
 * Compile-time DI completeness validation for a declared NestJS-style module
 * discipline. Type-only: there is no runtime validation here — NestJS already
 * validates at bootstrap. Everything in this package happens in the type system.
 *
 * v0 supports one explicitly declared style; it does not work in general.
 * See README.md ("Supported style — the v0 discipline").
 *
 * This file is a barrel: it only re-exports the public API. The implementation
 * lives in the per-concern modules (tokens, ignored, module, providers,
 * exports, check, define-module, for-root).
 */

export type { AnyClass } from './tokens';
export type { TypeDiIgnored, IsIgnored } from './ignored';
export type { ModuleRef, ModuleDecl } from './module';
export type {
	FactoryProvider,
	ProviderEl,
	ProviderInstance,
} from './providers';
export type { EffectiveExports } from './exports';
export type { MissingFor, FactoryInjectLongerThanParams } from './check';
export { defineModule } from './define-module';
export type { ImportaArray } from './for-root';
export { importaArray, forRoot } from './for-root';
