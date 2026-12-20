import { Module, Injectable } from '@nestjs/common';
import { defineModule } from '../../src/define-module';
import type { NestwireModule } from '../../src/define-module';

/** Reads the flattened export surface a module type carries. */
type ExportsOf<M> = M extends NestwireModule<infer E> ? E : never;

@Injectable()
class LeafService {}

// Host classes give the DynamicModules their `module` reference — that is what
// makes a defineModule result a valid Nest module (importable / re-exportable).
@Module({})
class LeafHost {}
@Module({})
class MidHost {}

// Leaf: a DynamicModule exporting LeafService.
const LeafModule = defineModule({
	module: LeafHost,
	providers: [LeafService],
	exports: [LeafService],
});

// Mid re-exports Leaf by listing it in `exports` — flattening must pull
// LeafService up into MidModule's own surface. Used as a type in the tests
// below (referenced via `typeof`), hence the leading underscore.
const _MidModule = defineModule({
	module: MidHost,
	imports: [LeafModule],
	exports: [LeafModule],
});

describe('defineModule', () => {
	it('carries the module own export as a flat symbol', () => {
		const leaf: ExportsOf<typeof LeafModule> = LeafService;
		expect(leaf).toBe(LeafService);
	});

	it('flattens re-exported modules into the surface (no recursion at use)', () => {
		// LeafService is reachable directly from MidModule's type…
		const mid: ExportsOf<typeof _MidModule> = LeafService;
		expect(mid).toBe(LeafService);
		// …and the re-exported module reference itself is no longer a member.
		// @ts-expect-error — flattened into LeafService, not kept as a module ref
		const gone: ExportsOf<typeof _MidModule> = LeafModule;
		expect(gone).toBe(LeafModule);
	});

	it('is still a valid @Module argument (ModuleMetadata compatible)', () => {
		@Module(defineModule({ providers: [LeafService], exports: [LeafService] }))
		class WrappedModule {}
		expect(WrappedModule).toBeDefined();
	});

	it('is the identity at runtime', () => {
		const spec = {
			module: LeafHost,
			providers: [LeafService],
			exports: [LeafService],
		};
		expect(defineModule(spec)).toBe(spec);
	});
});
