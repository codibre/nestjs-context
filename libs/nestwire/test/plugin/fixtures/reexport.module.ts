import { Module } from './decorators';
import { LoggerModule } from './logger.module';

@Module({
	imports: [LoggerModule],
	exports: [LoggerModule],
})
export class SharedModule {}
