import { Module, Injectable } from '@nestjs/common';

// Helper (lives in _helpers/, so the parity fixture scan skips it).
// The ORIGIN module — provides and exports Dep.
@Injectable()
export class Dep {}
@Module({ providers: [Dep], exports: [Dep] })
export class OriginModule {}
