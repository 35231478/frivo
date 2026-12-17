import { cn } from "@/lib/utils";
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCategorias, temRateio } from "@/lib/financeiro/rateio";

/** A conta tem o que mostrar no selo (categoria ligada, texto antigo ou rateio); sem isso o selo é só o "—" */
export function contaTemCategoria(
  conta: { categoriaId?: string | null; categoria?: string | null; rateio?: readonly { categoriaId: string }[] | null },
  categorias: readonly CategoriaFinanceiraOpcao[],
): boolean {
  return temRateio(conta.rateio) || !!categoriaDaConta(conta, categorias);
}

/**
 * Selo da categoria de uma conta: nome e cor da categoria LIGADA por id (renomear a categoria muda
 * o selo junto); conta antiga sem vínculo mostra o texto que tinha, em cinza. Conta com rateio (duas categorias ou
 * mais): "2 categorias" no lugar do nome, com as categorias no title (a gaveta mostra o rateio inteiro).
 */
export function CategoriaBadge({ conta, categorias, linhaUnica }: {
  conta: { categoriaId?: string | null; categoria?: string | null; rateio?: readonly { categoriaId: string; categoriaNome?: string | null }[] | null };
  categorias: readonly CategoriaFinanceiraOpcao[];
  /** Tabela densa: uma linha só, cortada com "…" (o nome inteiro fica no title) */
  linhaUnica?: boolean;
}) {
  if (conta.rateio && temRateio(conta.rateio)) {
    const nomes = conta.rateio.map((l) => l.categoriaNome ?? categorias.find((c) => c.id === l.categoriaId)?.nome ?? "—");
    return (
      <span className={cn("text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-alt text-ink", linhaUnica ? "inline-block max-w-full truncate align-middle" : "inline-flex items-center gap-1")}
        data-categoria="rateio" data-categorias-rateio={conta.rateio.length} title={nomes.join(" · ")}>
        {rotuloCategorias(conta.rateio.length)}
      </span>
    );
  }
  const cat = categoriaDaConta(conta, categorias);
  if (!cat) return <span className="text-ink-subtle">—</span>;
  return (
    <span
      className={cn("text-[11px] font-medium px-2 py-0.5 rounded-full", linhaUnica ? "inline-block max-w-full truncate align-middle" : "inline-flex items-center gap-1")}
      style={{ backgroundColor: `${cat.cor}1a`, color: cat.cor }}
      data-categoria={cat.id ?? "sem-cadastro"}
      title={cat.semCadastro ? "Categoria antiga, sem cadastro: escolha uma categoria na edição" : !cat.ativo ? "Categoria inativa" : linhaUnica ? cat.nome : undefined}
    >
      {cat.nome}{cat.semCadastro ? " (sem cadastro)" : !cat.ativo ? " (inativa)" : ""}
    </span>
  );
}
