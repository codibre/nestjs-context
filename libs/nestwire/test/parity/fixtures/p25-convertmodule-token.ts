import { Module, Injectable, Inject } from '@nestjs/common';
import { convertModule } from '../../../src/contract';

// Parity: convertModule declares a string TOKEN in its export surface — the
// common `@Inject` pattern, now for ecosystem modules too. The consumer injects
// it with @Inject(TOKEN). Nest resolves the token through the DynamicModule;
// the plugin reads the brand's literal type and resolves the token with the
// SAME semantics the @Module/dynModule paths use. Both stay silent.
export const CACHE = 'CACHE';

class CacheHost {}

@Injectable()
class CacheService {
	readonly tag = 'cache';
}

// An opaque "third-party" module, re-typed as exporting the CACHE token.
const ThirdPartyCache = {
	module: CacheHost,
	providers: [{ provide: CACHE, useClass: CacheService }],
	exports: [CACHE],
};

const CacheModule = convertModule<[typeof CACHE]>(ThirdPartyCache);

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
