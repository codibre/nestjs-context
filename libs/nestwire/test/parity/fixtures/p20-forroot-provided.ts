import { Module, Injectable } from '@nestjs/common';
import { dynModule } from '../../../src/dyn-module';

// Parity: the forRoot pattern, done right. FooModule.forRoot() returns a
// dynModule exporting FooService (no explicit return type — an explicit
// `: DynamicModule` would erase the brand). BarService consumes FooService.
// Nest resolves it through the DynamicModule; the plugin reads the same
// surface off the dynModule's type. Both stay silent.
@Injectable()
export class FooService {}

export class FooModule {
	static forRoot() {
		return dynModule({
			module: FooModule,
			providers: [FooService],
			exports: [FooService],
		});
	}
}

@Injectable()
export class BarService {
	constructor(private readonly foo: FooService) {}
}

@Module({
	imports: [FooModule.forRoot()],
	providers: [BarService],
	exports: [],
})
export class AppModule {}
