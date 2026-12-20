import { Module, Injectable } from '@nestjs/common';

// Parity: BARE primitive parameter — Nest emits the String constructor as the
// token, finds no provider, fails. Plugin reports it (unresolvable type).
@Injectable()
export class Consumer {
	constructor(private name: string) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
