/**
 * `next/font/local` fora do Next (vitest): o de verdade só existe na compilação do Next e lança em tempo de execução.
 * Aqui devolve o mesmo formato (className, style, variable), para os componentes que usam uma fonte local renderizarem
 * nos testes. Ligado em vitest.config.ts (resolve.alias).
 */
export default function localFont(op: { src: string | { path: string }[]; variable?: string; fallback?: string[] }) {
  const arquivo = typeof op.src === "string" ? op.src : op.src[0]?.path ?? "";
  const nome = arquivo.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") ?? "fonte";
  return {
    className: `fonte-local-${nome}`,
    variable: op.variable ?? `--fonte-local-${nome}`,
    style: { fontFamily: [`'${nome}'`, ...(op.fallback ?? [])].join(", ") },
  };
}
