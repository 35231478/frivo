import { cn } from "@/lib/utils";

/**
 * O campo Local do relatório mensal (portal e escritório): o contrato inteiro, que abre com o resumo por local, ou um
 * local só. Sem JavaScript: vai no formulário como `local`. Contrato de um local não mostra nada. `soPorLocal` (o gerente
 * da loja no portal): sem a opção do contrato inteiro; com um local só, ele vai escondido no formulário.
 */
export function LocalDoRelatorio({ id, locais, soPorLocal, className }: { id: string; locais: { id: string; nome: string }[]; soPorLocal?: boolean; className?: string }) {
  if (soPorLocal && locais.length === 1) return <input type="hidden" name="local" value={locais[0].id} data-local-relatorio />;
  if (locais.length < 2) return null;
  const emOrdem = [...locais].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  return (
    <select id={id} name="local" aria-label="Local" defaultValue={soPorLocal ? emOrdem[0].id : ""} data-local-relatorio
      className={cn("bg-white border border-surface-border rounded-lg px-2.5 h-10 text-sm text-ink focus:outline-none focus:border-primary-500", className)}>
      {!soPorLocal && <option value="">Todos os locais, com resumo</option>}
      {emOrdem.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
    </select>
  );
}
