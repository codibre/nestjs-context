# AGENTS.md — nestwire

Rules for anyone (human or agent) working in this library. They are deliberately
short: they exist to remove judgment calls, not to add them.

## 1. Source of truth: NestJS bootstrap

NestJS runtime behavior at bootstrap (`NestFactory.create`) is the single source
of truth for this library.

- Every compile-time diagnostic nestwire emits must correspond to an error Nest
  would actually throw during bootstrap. WHY: the library's entire value is
  moving Nest's runtime wiring failures to compile time.
- Conversely, wiring that Nest boots successfully must never be reported — a
  false positive breaks parity just as much as a false negative.
- When Nest's behavior is unclear, do not reason from first principles: run the
  wiring against real Nest and mirror what the runtime does. The parity harness
  in `test/parity/` exists for exactly this.

## 2. `ignored` vs `unresolvable`

The decision is made by one question only: **would Nest fail at bootstrap?**

- **Nest fails → report.** Example: a bare interface as a constructor parameter
  — the type is erased at runtime, so no injection token exists and Nest cannot
  resolve the dependency. This is `unresolvable`, never `ignored`.
- **Nest boots → stay silent.** Examples: `@Optional()` dependencies, tokens
  supplied via `@Inject(...)`, and class parameters whose token is in the
  module's available set (own providers + flattened exports of imported
  modules, re-export chains resolved).
- The analyzer's `ignored` verdict means only "not a class token". It is a
  classification for tooling, never a verdict of harmlessness, and never a
  reason to skip reporting. The plugin (`src/plugin/`) is the only surface that
  emits diagnostics.
- There is no third option. A case that does not fit the two outcomes above is
  resolved by §1: reproduce it against real Nest bootstrap and mirror it.

## 3. Tie-breaker

When in doubt about any classification, diagnostic, or exemption, come back to
§1: what does Nest do at bootstrap? Mirror it — nothing more, nothing less.
No diagnostic, ignore-list, or exemption may exist that Nest itself does not
imply.

## 4. Out of scope (for now)

- Circular `forwardRef` chains are not validated.
- Global modules on COMPILED code are not validated: nestwire reads a module's
  exports off source or types, and a compiled global's exports are neither.
  Source `@Global()` classes and `forRoot({ isGlobal: true })` calls are
  promoted program-wide; for a compiled global, list its tokens with
  `registerGlobal([...])`.
- Third-party or compiled modules whose source nestwire cannot read are not
  validated; `convertModule` types them, `registerGlobal` declares their tokens
  resolved everywhere, and the `nestwire/types/*` shadows re-type well-known
  packages (e.g. `@nestjs/config`) so the engine sees their export surface.
