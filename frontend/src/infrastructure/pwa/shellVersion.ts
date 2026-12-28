// While a deploy spreads, a server still on the old version can answer the new worker with the old index.html (ADR-0026).
export function isShellOfThisVersion(html: string, versionFiles: ReadonlySet<string>): boolean {
  const named = html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [];
  return named.length > 0 && named.every((file) => versionFiles.has(file));
}
