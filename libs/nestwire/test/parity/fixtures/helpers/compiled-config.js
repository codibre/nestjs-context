'use strict';
// A COMPILED third-party module — the kind nestwire's AST pass cannot read.
// Hand-written CJS (no TS source ships with it): at runtime it is a real Nest
// module (providers + exports MetricsService); in the type program it appears
// only through compiled-config.d.ts (declaration-only, no decorator metadata),
// so the engine cannot see its exports. `registerGlobal` is the escape hatch
// that makes them resolvable anyway.
Object.defineProperty(exports, '__esModule', { value: true });
const common_1 = require('@nestjs/common');

class MetricsService {}
exports.MetricsService = MetricsService;

class MetricsConfigModule {}
(0, common_1.Module)({
	providers: [MetricsService],
	exports: [MetricsService],
})(MetricsConfigModule);
exports.MetricsConfigModule = MetricsConfigModule;
