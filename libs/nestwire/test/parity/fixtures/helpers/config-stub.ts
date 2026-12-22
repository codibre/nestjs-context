import { DynamicModule } from '@nestjs/common';
import type { DynModule } from '../../../../src/dyn-module';

/**
 * Local stand-in for a compiled third-party config module — the `@nestjs/config`
 * shape the issue reports. The real package is ESM-only in this registry (and
 * has no CJS build with `isGlobal`), so the parity fixtures cannot `require`
 * it; this stub reproduces exactly what the engine needs to see and what Nest
 * needs to honor:
 *
 * - `forRoot` returns a value branded with the SAME `__nestwireExports__`
 *   phantom `dynModule` stamps (imported from src, so it cannot drift);
 * - `isGlobal` is honored through Nest's own `DynamicModule.global` (what
 *   `@nestjs/config` does internally), so the Nest runtime truth is real.
 *
 * The type-level shadow (`nestwire/types/nestjs-config`) is covered by the
 * e2e suites (tsserver / CLI / nest build — all type-only) and the probe.
 */
export class ConfigService {
	get(key: string): string | undefined {
		void key;
		return undefined;
	}
}

export class ConfigModule {
	static forRoot(
		options: { isGlobal?: boolean } = {},
	): DynamicModule & DynModule<ConfigService> {
		const spec = {
			module: ConfigModule,
			global: !!options.isGlobal,
			providers: [ConfigService],
			exports: [ConfigService],
		};
		return spec as unknown as DynamicModule & DynModule<ConfigService>;
	}
}
