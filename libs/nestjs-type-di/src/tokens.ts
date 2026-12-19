/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

/** Anything usable as an injection token: a class or an abstract class. */
export type AnyClass = abstract new (...args: any[]) => any;
