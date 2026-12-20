import { Module, Injectable } from '@nestjs/common';
import { dynModule } from '../../src/dyn-module';
import type { DynModule } from '../../src/dyn-module';

/** Reads the flattened export surface a module type carries. */
type ExportsOf<M> = M extends DynModule<infer E> ? E : never;

@Injectable()
class LeafService {}

// Host classes give the DynamicModules their `module` reference — that is what
// makes a dynModule result a valid Nest module (importable / re-exportable).
@Module({})
class LeafHost {}
@Module({})
class MidHost {}

// Leaf: a dynamic module exporting LeafService.
const LeafModule = dynModule({
	module: LeafHost,
	providers: [LeafService],
	exports: [LeafService],
});

// Mid re-exports Leaf by listing it in `exports` — flattening must pull
// LeafService up into MidModule's own surface. Used as a type in the tests
// below (referenced via `typeof`), hence the leading underscore.
const _MidModule = dynModule({
	module: MidHost,
	imports: [LeafModule],
	exports: [LeafModule],
});

describe('dynModule', () => {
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

	it('is the identity at runtime', () => {
		const spec = {
			module: LeafHost,
			providers: [LeafService],
			exports: [LeafService],
		};
		expect(dynModule(spec)).toBe(spec);
	});
});
