import { Injectable, Module } from '@nestjs/common';
import { registerGlobal } from '../../../src/register-global';
import { MetricsConfigModule, MetricsService } from './helpers/compiled-config';

// #29 escape hatch: MetricsConfigModule is COMPILED — the engine cannot read
// its exports, so injecting MetricsService would be a false positive (Nest
// boots it fine through the import below). `registerGlobal([MetricsService])`
// declares the token resolved everywhere; the engine stays silent and Nest
// boots — parity holds.
registerGlobal([MetricsService]);

@Injectable()
export class ReportService {
	constructor(private readonly metrics: MetricsService) {
		void metrics;
	}
}

@Module({ imports: [MetricsConfigModule], providers: [ReportService] })
export class ReportModule {}

@Module({ imports: [ReportModule] })
export class AppModule {}
