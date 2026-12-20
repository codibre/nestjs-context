import { Module } from './decorators';
import { Clock, DbClient, Logger } from './types';

export class DbServiceImpl extends DbClient {
	constructor(private clock: Clock) {
		super();
	}
}

@Module({
	providers: [
		{ provide: DbClient, useClass: DbServiceImpl },
		{
			provide: Logger,
			useFactory: (): Logger => new Logger(),
			inject: [Clock],
		},
	],
	exports: [],
})
export class AppModule {}
