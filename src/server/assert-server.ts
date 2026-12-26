/**
 * Runtime server-only boundary check.
 * Throws immediately if any module under src/server/* is accidentally bundled
 * and executed inside a browser runtime.
 */
export function assertServerOnly(moduleName: string): void {
  if (typeof window !== "undefined") {
    throw new Error(
      `Security boundary violation: "${moduleName}" is server-only and must never run in client code.`
    );
  }
}
