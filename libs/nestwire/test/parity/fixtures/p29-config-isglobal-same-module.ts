import { Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from './helpers/config-stub';

@Injectable()
export class FeatureService {
	constructor(private readonly config: ConfigService) {
		void config;
	}
}

// #29: `ConfigModule.forRoot({ isGlobal: true })` in the app module — the
// branded `forRoot` (the same shape the type-level shadow stamps) makes the
// engine resolve ConfigService for the importer and promote it program-wide.
// Nest boots (the stub honors `global` through DynamicModule.global); the
// plugin stays silent.
@Module({
	imports: [ConfigModule.forRoot({ isGlobal: true })],
	providers: [FeatureService],
})
export class AppModule {}
