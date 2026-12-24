"use client";

/**
 * Contratos (itens, 15/12) — os itens de serviço do contrato, como na venda recorrente: a lista (serviço do catálogo ou
 * criado ali mesmo, quantidade, valor unitário, subtotal), o desconto em R$ ou % e o total líquido, que é o valor de
 * cada cobrança (derivado: a tela só mostra; o servidor recalcula). A tabela é a mesma do orçamento e da medição.
 */
import { ItensTabela, CampoNumero, type CadastroCatalogo, type CatalogoItem, type ItemTabela, type TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";
import { totaisDoContrato, type DescontoContrato, type ItemContrato, type TipoDescontoContrato } from "@/lib/contratos/itens";
import { cn, formatarMoeda } from "@/lib/utils";

/** A linha da tabela → o item do contrato (o que vai para o servidor) */
export const itemDaTabela = (it: ItemTabela): ItemContrato => ({
  servicoId: it.catalogoId ?? null, descricao: it.descricao, quantidade: Number(it.quantidade) || 0, valorUnitario: Number(it.valorUnitario) || 0,
});

/** O item gravado → a linha da tabela */
export const linhaDoItem = (it: { id?: string; servicoId: string | null; descricao: string; quantidade: unknown; valorUnitario: unknown }, i: number): ItemTabela => ({
  id: it.id ?? `item-${i}`, catalogoId: it.servicoId, descricao: it.descricao, quantidade: Number(it.quantidade) || 0, valorUnitario: Number(it.valorUnitario) || 0,
});

export function ItensDoContrato({ itens, onChange, desconto, onDesconto, catalogo, cadastro, tabela, tabelaDoClienteId, erroDesconto }: {
  itens: ItemTabela[];
  onChange: (itens: ItemTabela[]) => void;
  desconto: DescontoContrato;
  onDesconto: (d: DescontoContrato) => void;
  catalogo: CatalogoItem[];
  cadastro?: CadastroCatalogo;
  tabela?: TabelaPrecoCliente | null;
  tabelaDoClienteId?: string | null;
  erroDesconto?: string;
}) {
  const totais = totaisDoContrato(itens.map(itemDaTabela), desconto);
  const tipo: TipoDescontoContrato = desconto.tipo ?? "VALOR";
  return (
    <div className="space-y-4" data-itens-contrato>
      <ItensTabela
        titulo="Itens"
        dica="Os serviços cobrados em cada cobrança do contrato. Eles vão para a medição e para a NFS-e, um por linha, com o serviço do catálogo (código fiscal e retenções)."
        labelAdicionar="Pesquisar serviço por nome ou código..."
        rotuloBusca="Selecione ou crie um item"
        catalogo={catalogo}
        itens={itens}
        onChange={onChange}
        tabela={tabela}
        tabelaDoClienteId={tabelaDoClienteId}
        // O valor do contrato é negociado: o preço da tabela do cliente sugere, não trava
        podeAlterarPrecoTabela
        cadastro={cadastro}
        nome="itens"
      />

      <div className="space-y-2" data-desconto-contrato>
        <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Desconto</p>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-surface-border overflow-hidden" role="radiogroup" aria-label="Tipo de desconto">
            {(["VALOR", "PERCENTUAL"] as const).map((t) => (
              <button
                key={t} type="button" role="radio" aria-checked={tipo === t} data-tipo-desconto={t}
                onClick={() => onDesconto({ tipo: t, valor: desconto.valor })}
                className={cn("px-3 h-9 text-sm font-medium transition-colors", tipo === t ? "bg-acento text-white" : "bg-white text-ink hover:bg-surface-alt")}
              >
                {t === "VALOR" ? "R$" : "%"}
              </button>
            ))}
          </div>
          <div className="w-40">
            <CampoNumero
              valor={desconto.valor ?? 0}
              onValor={(v) => onDesconto({ tipo, valor: v > 0 ? v : null })}
              casas={2}
              aria-label={tipo === "VALOR" ? "Desconto em reais" : "Desconto em percentual"}
              aria-invalid={erroDesconto ? true : undefined}
              data-campo-desconto
              className={cn("h-9 !border-surface-border !bg-white", erroDesconto && "!border-atrasado")}
            />
          </div>
        </div>
        {erroDesconto && <p className="text-xs text-atrasado-texto" role="alert">{erroDesconto}</p>}
      </div>

      <div className="rounded-lg border border-surface-border bg-surface-alt/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3" data-total-contrato>
        <p className="text-sm font-semibold text-ink">Total de cada cobrança</p>
        <div className="flex flex-wrap items-end justify-end gap-x-3 gap-y-1 text-right tabular-nums">
          <div><p className="text-[11px] text-ink-muted">Itens (R$)</p><p className="text-sm font-semibold text-ink" data-total-itens>{formatarMoeda(totais.itens)}</p></div>
          <span className="pb-0.5 text-ink-muted">−</span>
          <div><p className="text-[11px] text-ink-muted">Desconto (R$)</p><p className="text-sm font-semibold text-atrasado-texto" data-total-desconto>{formatarMoeda(totais.desconto)}</p></div>
          <span className="pb-0.5 text-ink-muted">=</span>
          <div><p className="text-[11px] text-ink-muted">Total líquido (R$)</p><p className="text-base font-bold text-ink" data-total-liquido>{formatarMoeda(totais.liquido)}</p></div>
        </div>
      </div>
    </div>
  );
}
