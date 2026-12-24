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

const SELO = "text-[11px] font-medium px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted";

/**
 * Selo da categoria de uma conta: o nome da categoria LIGADA por id (renomear a categoria muda o selo junto); conta
 * antiga sem vínculo mostra o texto que tinha. Cinza em todas as linhas, como no Conta Azul (auditoria, linha 688): a
 * cor da lista é da situação; a da categoria fica no cadastro e nos gráficos. Conta com rateio (duas categorias ou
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
      <span className={cn(SELO, linhaUnica ? "inline-block max-w-full truncate align-middle" : "inline-flex items-center gap-1")}
        data-categoria="rateio" data-categorias-rateio={conta.rateio.length} title={nomes.join(" · ")}>
        {rotuloCategorias(conta.rateio.length)}
      </span>
    );
  }
  const cat = categoriaDaConta(conta, categorias);
  if (!cat) return <span className="text-ink-subtle">—</span>;
  return (
    <span
      className={cn(SELO, linhaUnica ? "inline-block max-w-full truncate align-middle" : "inline-flex items-center gap-1")}
      data-categoria={cat.id ?? "sem-cadastro"}
      title={cat.semCadastro ? "Categoria antiga, sem cadastro: escolha uma categoria na edição" : !cat.ativo ? "Categoria inativa" : linhaUnica ? cat.nome : undefined}
    >
      {cat.nome}{cat.semCadastro ? " (sem cadastro)" : !cat.ativo ? " (inativa)" : ""}
    </span>
  );
}
