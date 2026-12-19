import type { AssertModule } from './check';
import type { ModuleDecl, ModuleRef } from './module';
import type { ProviderEl } from './providers';
import type { AnyClass } from './tokens';

/**
 * Declares a module and validates, at compile time, that every constructor
 * parameter of every provider is resolvable: provided in the same module, or
 * exported (directly or through re-exports, recursively) by an imported module.
 *
 * Runtime is identity: the value is the spec itself. All the power is in the types.
 */
export function defineModule<
	const P extends readonly ProviderEl[],
	const E extends readonly AnyClass[] = readonly [],
	const R extends readonly ModuleRef[] = readonly [],
	const I extends readonly ModuleRef[] = readonly [],
>(
	spec: {
		providers: P;
		exports?: E;
		reexports?: R;
		imports?: I;
	} & AssertModule<P, E, I>,
): ModuleDecl<P, E, R> {
	return spec as unknown as ModuleDecl<P, E, R>;
}
