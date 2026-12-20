import { Module, Injectable } from '@nestjs/common';

// Parity: BARE interface parameter — erased at runtime, no token. Nest fails,
// plugin reports it (this is the case the old auto-ignore wrongly let pass).
export interface Config {
	url: string;
}
@Injectable()
export class Consumer {
	constructor(private cfg: Config) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
