import { Module } from './decorators';
import { SharedModule } from './reexport.module';
import { Logger } from './types';

export class Service {
	constructor(private logger: Logger) {}
}

@Module({
	imports: [SharedModule],
	providers: [Service],
	exports: [],
})
export class AppModule {}
