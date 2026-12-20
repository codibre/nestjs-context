import { Module } from './decorators';
import { Logger } from './types';

@Module({
	providers: [Logger],
	exports: [Logger],
})
export class LoggerModule {}
