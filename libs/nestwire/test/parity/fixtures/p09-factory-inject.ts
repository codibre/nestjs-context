import { Module, Injectable } from '@nestjs/common';

// Parity: useFactory with an inject[] whose dependency is provided → OK.
@Injectable()
export class Dep {
	value = 'd';
}
@Module({
	providers: [
		Dep,
		{ provide: 'F', useFactory: (d: Dep) => d.value, inject: [Dep] },
	],
	exports: [],
})
export class AppModule {}
