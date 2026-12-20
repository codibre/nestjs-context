import { Module, Injectable } from '@nestjs/common';

// Parity: useFactory with an OPTIONAL inject entry that is absent → Nest injects
// undefined, plugin stays silent.
@Injectable()
export class Dep {}
@Module({
	providers: [
		{
			provide: 'F2',
			useFactory: (d?: Dep) => (d ? 'yes' : 'no'),
			inject: [{ token: Dep, optional: true }],
		},
	],
	exports: [],
})
export class AppModule {}
