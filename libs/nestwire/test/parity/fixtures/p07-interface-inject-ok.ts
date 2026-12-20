import { Module, Injectable, Inject } from '@nestjs/common';

// Parity: interface type WITH @Inject(token) — the idiomatic way. The token is
// provided, so Nest bootstraps and the plugin stays silent (the type annotation
// is irrelevant once @Inject supplies the token).
export interface Config {
	url: string;
}
export const CFG = 'CFG';
@Injectable()
export class Consumer {
	constructor(@Inject(CFG) private cfg: Config) {}
}
@Module({
	providers: [Consumer, { provide: CFG, useValue: { url: 'x' } }],
	exports: [],
})
export class AppModule {}
