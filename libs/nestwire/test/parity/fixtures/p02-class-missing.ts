import { Module, Injectable } from '@nestjs/common';

// Parity: class dependency is NOT provided → Nest fails, plugin reports it.
@Injectable()
export class Dep {}
@Injectable()
export class Consumer {
	constructor(private dep: Dep) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
