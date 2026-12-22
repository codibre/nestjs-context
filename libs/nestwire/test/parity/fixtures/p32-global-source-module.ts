import { Global, Injectable, Module } from '@nestjs/common';

@Injectable()
export class MetricsCollector {
	readonly tag = 'metrics';
}

@Global()
@Module({ providers: [MetricsCollector], exports: [MetricsCollector] })
export class MetricsModule {}

@Injectable()
export class ReportService {
	constructor(private readonly metrics: MetricsCollector) {
		void metrics;
	}
}

// AGENTS §4 (updated by this change): source `@Global()` modules ARE
// validated — their export surface is promoted program-wide. ReportService
// lives in a module that does NOT import MetricsModule; Nest boots and the
// plugin stays silent.
@Module({ providers: [ReportService] })
export class ReportModule {}

@Module({ imports: [MetricsModule, ReportModule] })
export class AppModule {}
