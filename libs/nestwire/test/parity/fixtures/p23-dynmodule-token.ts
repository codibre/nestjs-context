import { Module, Injectable, Inject } from '@nestjs/common';
import { dynModule } from '../../../src/dyn-module';

// Parity: dynModule exports a string TOKEN — the common `@Inject` pattern. The
// consumer injects it with @Inject(TOKEN). Nest resolves the token through the
// DynamicModule; the plugin resolves it through the SAME token engine the
// @Module path uses. Both stay silent.
export const CACHE = 'CACHE';

class CacheHost {}

@Injectable()
class CacheService {
	readonly tag = 'cache';
}

const CacheModule = dynModule({
	module: CacheHost,
	providers: [{ provide: CACHE, useClass: CacheService }],
	exports: [CACHE],
});

@Injectable()
class ReportService {
	constructor(@Inject(CACHE) private readonly cache: CacheService) {}
}

@Module({
	imports: [CacheModule],
	providers: [ReportService],
	exports: [],
})
export class AppModule {}
