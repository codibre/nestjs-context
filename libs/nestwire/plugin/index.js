'use strict';
// Literal entry point for tsserver plugin resolution.
//
// tsserver resolves plugin names with Node10-style resolution and the Exports
// feature disabled (see `tryResolveJSModuleWorker` in the TypeScript source),
// so the tsconfig plugin name `nestwire/plugin` is resolved as the
// LITERAL path `plugin/index.js` — the package `exports` map is never consulted.
// This shim re-exports the compiled plugin from dist/ so both resolvers land on
// the same module: tsserver via this literal path, Node/TS via the exports map.
module.exports = require('../dist/plugin/index.js');
