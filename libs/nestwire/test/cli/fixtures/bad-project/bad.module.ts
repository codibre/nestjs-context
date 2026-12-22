import { Module } from './decorators';
import { Clock } from './types';

export class Repo {
	constructor(private clock: Clock) {}
}

@Module({ providers: [Repo] })
export class AppModule {}
