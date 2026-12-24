import Link from "next/link";
import { Pencil } from "lucide-react";
import { temGrupos } from "@/lib/orcamentos/grupos";
import { TabelaGrupo, juntarPorPavimento, type GrupoDoc, type ItemDoc } from "@/components/orcamento/orcamento-documento";
import { AdicionarDespesaOrcamento, EditarDespesaOrcamento } from "@/components/orcamento/despesas-orcamento";
import { calcularOrcamento, type TipoDesconto } from "@/lib/orcamentos/calculo";
import { opcoesDoDocumento } from "@/lib/orcamentos/documento-opcoes";
import { motivoDaLinhaDoOrcamento } from "@/lib/edicao-contexto";
import { formatarMoeda } from "@/lib/utils";

const n = (v: unknown) => Number(v ?? 0) || 0;

export interface OrcamentoDosItens {
  id: string;
  status: string;
  servicos: ItemDoc[];
  produtos: ItemDoc[];
  despesas: ItemDoc[];
  descontoServicos?: unknown;
  tipoDescontoServicos?: string | null;
  descontoProdutos?: unknown;
  tipoDescontoProdutos?: string | null;
  descontosPavimento?: unknown;
  issAliquota?: unknown;
  mostrarMateriais?: boolean | null;
  cobrancaMateriais?: string | null;
}

/**
 * Parte 18c: a aba ITENS como no Field: três tabelas (Produtos, Serviços e Despesas) e, embaixo, Subtotal, Desconto e
 * Total. As contas são as do cálculo único (lib/orcamentos/calculo): o desconto é o dos grupos (serviços e produtos),
 * o ISS dos serviços aparece em linha própria (é a tela do escritório) e as despesas somam como vieram.
 *
 * Editar é um jeito só, como no Conta Azul: produtos e serviços mudam no formulário do orçamento (catálogo, materiais e
 * preço de tabela). A despesa, que não está no formulário, tem a janela dela. Só no rascunho; o vencido fica travado
 * até o Reabrir (`travado`).
 */
export function ItensOrcamento({ orcamento, podeEditar, faturado, travado }: {
  orcamento: OrcamentoDosItens;
  /** Rascunho e Orçamentos › Editar */
  podeEditar: boolean;
  faturado: boolean;
  /** O vencido: "use Reabrir para editar". Nada se edita (sem lápis e sem incluir) */
  travado: string | null;
}) {
  const o = orcamento;
  // Com pavimento, uma tabela só, na ordem deles
  const agrupado = temGrupos([...o.servicos, ...o.produtos]);
  const t = calcularOrcamento({
    servicos: o.servicos, produtos: o.produtos, despesas: o.despesas, issAliquota: o.issAliquota,
    descontoServicos: o.descontoServicos, tipoDescontoServicos: (o.tipoDescontoServicos ?? "VALOR") as TipoDesconto,
    descontoProdutos: o.descontoProdutos, tipoDescontoProdutos: (o.tipoDescontoProdutos ?? "VALOR") as TipoDesconto,
  });
  const linhas = (l: ItemDoc[]) => l.map((it) => ({ quantidade: n(it.quantidade), valorUnitario: n(it.valorUnitario), valorTotal: n(it.valorTotal) }));
  const grupos: Record<"produtos" | "servicos" | "despesas", GrupoDoc> = {
    produtos: { itens: linhas(o.produtos), subtotal: t.subtotalProdutos, desconto: t.descontoProdutos, total: t.totalProdutos },
    servicos: { itens: linhas(o.servicos), subtotal: t.subtotalServicos, desconto: t.descontoServicos, total: t.totalServicos, issAliquota: t.issAliquota, valorIss: t.valorIss },
    despesas: { itens: linhas(o.despesas), subtotal: t.totalDespesas, desconto: 0, total: t.totalDespesas },
  };
  const motivoDespesa = travado ?? motivoDaLinhaDoOrcamento({}, { status: o.status, faturado });
  const incluir = podeEditar && !travado;
  const subtotal = t.subtotalServicos + t.subtotalProdutos + t.totalDespesas;

  const linkFormulario = (rotulo: string, chave: string) => incluir ? (
    <Link href={`/orcamentos/${o.id}/editar`} className="btn-outline !px-3 !py-1.5" data-editar-itens={chave}>
      <Pencil className="w-3.5 h-3.5" aria-hidden /> {rotulo}
    </Link>
  ) : null;
  const cabecalho = (titulo: string, total: number, acao: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3 mb-2">
      <h3 className="card-title">{titulo} <span className="ml-1 text-sm font-normal text-ink-muted tabular-nums">({total})</span></h3>
      {acao}
    </div>
  );
  const vazio = (texto: string, chave: string) => <p className="text-sm text-ink-muted py-3" data-grupo-vazio={chave}>{texto}</p>;

  return (
    <div className="space-y-2" data-itens-orcamento>
      {agrupado && (
        <div className="border-b border-surface-border pb-2 [&>section:first-child]:pt-0" data-grupo-itens="pavimentos">
          <TabelaGrupo titulo="Itens" rotulo="itens" tipoCatalogo="produto" {...juntarPorPavimento(o.servicos, o.produtos, grupos.servicos, grupos.produtos, o.descontosPavimento)}
            opcoes={opcoesDoDocumento(o)} regraMateriais={o.cobrancaMateriais}
            cabecalho={cabecalho("Itens", o.servicos.length + o.produtos.length, linkFormulario("Editar itens", "pavimentos"))} />
        </div>
      )}
      {!agrupado && <>
      {/* O cartão já tem a margem: o primeiro grupo começa no alto */}
      <div className="border-b border-surface-border pb-2 [&>section:first-child]:pt-0" data-grupo-itens="produtos">
        {o.produtos.length ? (
          <TabelaGrupo titulo="Produtos" rotulo="produtos" tipoCatalogo="produto" itens={o.produtos} grupo={grupos.produtos}
            cabecalho={cabecalho("Produtos", o.produtos.length, linkFormulario("Editar produtos", "produto"))} />
        ) : <section className="py-4">{cabecalho("Produtos", 0, linkFormulario("Incluir produto", "produto"))}{vazio("Nenhum produto.", "produtos")}</section>}
      </div>
      <div className="border-b border-surface-border pb-2" data-grupo-itens="servicos">
        {o.servicos.length ? (
          <TabelaGrupo titulo="Serviços" rotulo="serviços" tipoCatalogo="servico" itens={o.servicos} grupo={grupos.servicos}
            opcoes={opcoesDoDocumento(o)} regraMateriais={o.cobrancaMateriais}
            cabecalho={cabecalho("Serviços", o.servicos.length, linkFormulario("Editar serviços", "servico"))} />
        ) : <section className="py-4">{cabecalho("Serviços", 0, linkFormulario("Incluir serviço", "servico"))}{vazio("Nenhum serviço.", "servicos")}</section>}
      </div>
      </>}
      <div className="border-b border-surface-border pb-2" data-grupo-itens="despesas">
        {o.despesas.length ? (
          <TabelaGrupo titulo="Despesas" rotulo="despesas" tipoCatalogo="despesa" itens={o.despesas} grupo={grupos.despesas}
            cabecalho={cabecalho("Despesas", o.despesas.length, incluir ? <AdicionarDespesaOrcamento orcamentoId={o.id} /> : null)}
            acaoLinha={travado ? undefined : (it) => it.id ? (
              <EditarDespesaOrcamento orcamentoId={o.id} travado={motivoDespesa}
                despesa={{ id: it.id, descricao: it.descricao, quantidade: n(it.quantidade), valorUnitario: n(it.valorUnitario), observacao: it.observacao ?? null }} />
            ) : null} />
        ) : (
          <section className="py-4">
            {cabecalho("Despesas", 0, incluir ? <AdicionarDespesaOrcamento orcamentoId={o.id} /> : null)}
            {vazio("Nenhuma despesa. Deslocamento, estadia e alimentação entram aqui.", "despesas")}
          </section>
        )}
      </div>

      {/* O fecho, como no Field: Subtotal, Desconto e Total (o ISS, quando há, em linha própria) */}
      <dl className="ml-auto w-full sm:w-96 pt-2 text-sm" data-resumo-itens>
        <div className="flex justify-between gap-3 px-2 py-1">
          <dt className="text-ink-muted">Subtotal</dt>
          <dd className="font-semibold text-ink tabular-nums" data-resumo-subtotal>{formatarMoeda(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-3 px-2 py-1">
          <dt className="text-ink-muted">Desconto</dt>
          <dd className={t.descontoTotal > 0 ? "text-atrasado tabular-nums" : "text-ink tabular-nums"} data-resumo-desconto>
            {t.descontoTotal > 0 ? `− ${formatarMoeda(t.descontoTotal)}` : formatarMoeda(0)}
          </dd>
        </div>
        {t.valorIss > 0 && (
          <div className="flex justify-between gap-3 px-2 py-1" data-resumo-iss>
            <dt className="text-ink-muted">ISS ({String(t.issAliquota).replace(".", ",")}%)</dt>
            <dd className="text-ink tabular-nums">+ {formatarMoeda(t.valorIss)}</dd>
          </div>
        )}
        <div className="flex justify-between items-center gap-3 rounded-md bg-primary-50 px-2 py-2 mt-1">
          <dt className="text-xs font-bold uppercase tracking-wider text-primary-700">Total</dt>
          <dd className="text-lg font-bold text-primary-700 tabular-nums" data-resumo-total>{formatarMoeda(t.totalGeral)}</dd>
        </div>
      </dl>
    </div>
  );
}
