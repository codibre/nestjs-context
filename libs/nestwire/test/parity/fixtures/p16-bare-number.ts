import { Module, Injectable } from '@nestjs/common';

// Parity: BARE number parameter — Nest emits Number, finds no provider, fails.
@Injectable()
export class Consumer {
	constructor(private n: number) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
