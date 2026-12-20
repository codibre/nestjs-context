import { Module, Injectable } from '@nestjs/common';

// Parity: BARE `any` parameter — erased at runtime, no token. Nest fails,
// plugin reports it.
@Injectable()
export class Consumer {
	constructor(private x: any) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
