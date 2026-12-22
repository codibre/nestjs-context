/**
 * nestwire
 *
 * Compile-time DI validation for NestJS modules, equivalent to the framework's
 * bootstrap behaviour: every injected token must resolve to a provider — in the
 * same module or exported by an imported one, following module re-exports
 * (`exports: [Module]`) recursively. Parameters whose type is erased at runtime
 * (bare interfaces, primitives, `any`) are reported, because Nest fails on them
 * too; `@Optional` injections are never reported.
 *
 * Entry points:
 * - `nestwire`        → analyzer + `dynModule` + `convertModule` (this barrel)
 * - `nestwire/plugin` → tsserver plugin (ts6 editor diagnostics)
 *
 * The ts6/ts7 flavor is selected automatically from the TypeScript version
 * installed in the analyzed project.
 */
export * from './analyzer';
export * from './contract';
export * from './dyn-module';
export * from './register-global';
