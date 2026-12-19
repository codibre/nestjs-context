/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

import type { AnyClass } from './tokens';

/** Reference to any module produced by `defineModule`. */
export type ModuleRef = ModuleDecl<any, any, any>;

/**
 * Phantom descriptor of a module. The type parameters record, for later
 * inspection: the declared providers (classes and useFactory descriptors),
 * the exported classes and the re-exported modules.
 */
export interface ModuleDecl<
	P extends readonly unknown[] = readonly [],
	E extends readonly AnyClass[] = readonly [],
	R extends readonly ModuleRef[] = readonly [],
> {
	readonly __providers?: P;
	readonly __exports?: E;
	readonly __reexports?: R;
}
