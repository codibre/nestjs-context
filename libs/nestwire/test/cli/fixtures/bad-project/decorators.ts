export function Module(metadata?: unknown): (target: unknown) => void {
	void metadata;
	return (target: unknown): void => {
		void target;
	};
}
