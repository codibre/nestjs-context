import { Module, Injectable } from '@nestjs/common';

// Parity: BARE inline object-type parameter — erased at runtime, no token.
// Nest fails, plugin reports it.
@Injectable()
export class Consumer {
	constructor(private cfg: { url: string }) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
