import { Module, Injectable } from '@nestjs/common';

// Parity: class dependency IS provided → Nest bootstraps, plugin stays silent.
@Injectable()
export class Dep {}
@Injectable()
export class Consumer {
	constructor(private dep: Dep) {}
}
@Module({ providers: [Dep, Consumer], exports: [] })
export class AppModule {}
