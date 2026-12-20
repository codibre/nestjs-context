import { Module, Injectable } from '@nestjs/common';

// Helper module (not scanned as a parity fixture — it lives in a subfolder).
// Provides + exports Dep so p17 can resolve it through a direct import.
@Injectable()
export class Dep {}
@Module({ providers: [Dep], exports: [Dep] })
export class DepModule {}
