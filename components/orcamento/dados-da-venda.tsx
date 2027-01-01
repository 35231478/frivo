import type { ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { meioComEntrada } from "@/lib/orcamentos/condicao-pagamento";
import { lerPlano, planoQueOClienteLe } from "@/lib/orcamentos/venda";
import { LABELS_FORMA_PAGAMENTO, formatarData, formatarMoeda } from "@/lib/utils";

/**
 * NOVA VENDA (23/12): no registro aberto, o que a venda tem a mais que o orçamento. Só aparece com a data da venda ou
 * alguma classificação preenchida; o orçamento de sempre continua igual.
 */
export async function DadosDaVendaAberta({ orcamento: o }: { orcamento: {
  dataVenda: Date | null; categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null; formaPagamento: string | null;
  naturezaId?: string | null; parcelasPlano: unknown; observacaoPagamento: string | null; observacaoNota: string | null; empresaId: string;
  totalGeral: unknown; assinadoEm: Date | null;
} }) {
  const comEntrada = planoQueOClienteLe(o);
  if (!comEntrada && !o.dataVenda && !o.categoriaId && !o.centroCustoId && !o.contaBancariaId && !o.observacaoPagamento && !o.observacaoNota) return null;
  const nome = { select: { nome: true } } as const;
  const [categoria, centro, conta, natureza] = await Promise.all([
    o.categoriaId ? prisma.categoriaFinanceira.findFirst({ where: { id: o.categoriaId, empresaId: o.empresaId }, ...nome }) : null,
    o.centroCustoId ? prisma.centroCusto.findFirst({ where: { id: o.centroCustoId, empresaId: o.empresaId }, ...nome }) : null,
    o.contaBancariaId ? prisma.contaBancaria.findFirst({ where: { id: o.contaBancariaId, empresaId: o.empresaId }, ...nome }) : null,
    o.naturezaId ? prisma.naturezaOperacao.findFirst({ where: { id: o.naturezaId, empresaId: o.empresaId }, ...nome }) : null,
  ]);
  const plano = comEntrada ?? lerPlano(o.parcelasPlano) ?? [];
  const linhas: [string, ReactNode][] = [
    ["Data da venda", o.dataVenda && formatarData(o.dataVenda)],
    ["Categoria financeira", categoria?.nome ?? "Categoria padrão"],
    ["Centro de custo", centro?.nome],
    ["Forma de pagamento", comEntrada ? meioComEntrada(o.formaPagamento) : o.formaPagamento?.trim()],
    ["Conta de recebimento", conta?.nome],
    [plano.length > 1 ? "Vencimentos" : "Vencimento", plano.length > 0 && (
      <ul className="space-y-0.5" data-vencimentos-da-venda={plano.length}>
        {plano.map((p, i) => <li key={i} className="tabular-nums">{comEntrada && (i === 0 ? "Entrada · " : `${i + 1}/${plano.length} · `)}{formatarData(p.vencimento)}{plano.length > 1 && ` · ${formatarMoeda(p.valor)}`}{p.forma && ` · ${LABELS_FORMA_PAGAMENTO[p.forma]}`}</li>)}
      </ul>
    )],
    ["Observações de pagamento", o.observacaoPagamento && <span className="whitespace-pre-line">{o.observacaoPagamento}</span>],
    ["Natureza de operação", natureza?.nome],
    ["Observações da nota fiscal", o.observacaoNota && <span className="whitespace-pre-line">{o.observacaoNota}</span>],
  ];
  return (
    <section className="card-padded" data-dados-da-venda>
      <h3 className="card-title mb-4">Dados da venda</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
        {linhas.filter(([, v]) => v).map(([rotulo, v]) => (
          <div key={rotulo} className="min-w-0">
            <dt className="text-xs font-semibold text-ink-muted mb-1">{rotulo}</dt>
            <dd className="text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
