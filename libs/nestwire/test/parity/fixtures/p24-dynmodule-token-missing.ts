import { Module, Injectable, Inject } from '@nestjs/common';
import { dynModule } from '../../../src/dyn-module';

// Parity: the consumer injects a TOKEN the imported dynModule does NOT export.
// Nest fails ("can't resolve dependencies"); the plugin reports the same token.
export const CACHE = 'CACHE';

class CacheHost {}

@Injectable()
class CacheService {
	readonly tag = 'cache';
}

const CacheModule = dynModule({
	module: CacheHost,
	providers: [{ provide: CACHE, useClass: CacheService }],
	exports: [], // deliberately does NOT export CACHE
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
