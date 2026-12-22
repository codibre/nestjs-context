import { Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from './helpers/config-stub';

@Injectable()
export class FeatureService {
	constructor(private readonly config: ConfigService) {
		void config;
	}
}

// #29 acceptance criterion: ConfigService injected in a feature module that
// does NOT import the config module — only the app module registers
// `forRoot({ isGlobal: true })`. Nest boots (a global module's exports resolve
// everywhere); the engine must promote the brand tokens program-wide and stay
// silent.
@Module({ providers: [FeatureService] })
export class FeatureModule {}

@Module({
	imports: [ConfigModule.forRoot({ isGlobal: true }), FeatureModule],
})
export class AppModule {}
