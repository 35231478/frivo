import { cn } from "@/lib/utils";

/**
 * O campo Local do relatório mensal (portal e escritório): o contrato inteiro, que abre com o resumo por local, ou um
 * local só. Sem JavaScript: vai no formulário como `local`. Contrato de um local não mostra nada.
 */
export function LocalDoRelatorio({ id, locais, className }: { id: string; locais: { id: string; nome: string }[]; className?: string }) {
  if (locais.length < 2) return null;
  const emOrdem = [...locais].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  return (
    <select id={id} name="local" aria-label="Local" defaultValue="" data-local-relatorio
      className={cn("bg-white border border-surface-border rounded-lg px-2.5 h-10 text-sm text-ink focus:outline-none focus:border-primary-500", className)}>
      <option value="">Todos os locais, com resumo</option>
      {emOrdem.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
    </select>
  );
}
