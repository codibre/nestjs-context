/* Minimal stand-ins for @nestjs/common's decorators, so fixtures stay
 * self-contained (no external module resolution needed). The plugin matches
 * decorators by callee name (`Module`, `Inject`, `Optional`), which these
 * preserve. */
/* eslint-disable @typescript-eslint/no-empty-function --
 * Stand-in decorators are intentionally permissive no-ops: the plugin reads
 * them from the AST by callee name and never calls them. */
export function Module(metadata?: unknown): (target: unknown) => void {
	void metadata;
	return (target: unknown): void => {
		void target;
	};
}

export function Inject(token?: unknown): any {
	void token;
	return (): void => {};
}

export function Optional(): any {
	return (): void => {};
}
