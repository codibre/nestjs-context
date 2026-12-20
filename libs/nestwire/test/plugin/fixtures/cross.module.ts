import { Module } from './decorators';
import { LoggerModule } from './logger.module';
import { Logger } from './types';

export class Service {
	constructor(private logger: Logger) {}
}

@Module({
	imports: [LoggerModule],
	providers: [Service],
	exports: [],
})
export class AppModule {}
