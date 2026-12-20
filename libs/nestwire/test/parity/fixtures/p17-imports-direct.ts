import { Module, Injectable } from '@nestjs/common';
import { Dep, DepModule } from './_helpers/dep.module';

// Parity: dependency resolved through a DIRECT import — the imported module
// exports Dep, so Nest bootstraps and the plugin stays silent.
@Injectable()
export class Consumer {
	constructor(private dep: Dep) {}
}
@Module({ imports: [DepModule], providers: [Consumer], exports: [] })
export class AppModule {}
