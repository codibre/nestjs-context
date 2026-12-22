import { Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from './helpers/config-stub';

@Injectable()
export class FeatureService {
	constructor(private readonly config: ConfigService) {
		void config;
	}
}

@Module({ providers: [FeatureService] })
export class FeatureModule {}

// #29 regression guard: WITHOUT `isGlobal`, ConfigService is NOT global —
// Nest fails on FeatureService, and the plugin must report the same provider
// and token. Pins that the promotion does not over-fire.
@Module({
	imports: [ConfigModule.forRoot(), FeatureModule],
})
export class AppModule {}
