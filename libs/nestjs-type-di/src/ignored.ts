/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

/**
 * Augment this interface (declaration merging) to declare types that cannot
 * serve as injection symbols and must be ignored by the completeness check:
 *
 * ```ts
 * declare module 'nestjs-type-di' {
 *   interface TypeDiIgnored {
 *     appConfig: AppConfig
 *     stringCache: Map<string, string>
 *   }
 * }
 * ```
 *
 * TypeScript cannot distinguish an interface from a class instance type
 * (structural typing), so interfaces reached through constructor parameters
 * must be declared here; otherwise they are reported as missing dependencies.
 * Built-in generics (`Map`, `Set`, `Promise`, ...) used as constructor
 * parameter types also need to be declared here.
 */
export interface TypeDiIgnored {}

type IgnoredTypes = TypeDiIgnored[keyof TypeDiIgnored];

/** Parameter types that are structurally provably not tokens. */
type IsAutoIgnored<H> = 0 extends 1 & H
	? true // any
	: unknown extends H
		? true // unknown
		: [H] extends [
					string | number | boolean | symbol | bigint | null | undefined | void,
			  ]
			? true // primitives (never lands here too)
			: [H] extends [readonly any[]]
				? true // arrays and tuples
				: [H] extends [(...args: never[]) => unknown]
					? true // functions
					: false;

/**
 * Whether a constructor parameter type `H` must be ignored by the checker.
 * True for auto-ignorable types and for types declared in {@link TypeDiIgnored}.
 */
export type IsIgnored<H> =
	IsAutoIgnored<H> extends true
		? true
		: [H] extends [IgnoredTypes]
			? true
			: false;
