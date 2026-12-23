/**
 * Análise de pagamentos e recebimentos no servidor (lib/financeiro/baixas.ts): as baixas do período, só da empresa,
 * com o mesmo filtro do Realizado do fluxo de caixa (fontesDoRealizado): estornada não conta; conta a receber
 * cancelada ou excluída e conta a pagar cancelada ficam fora; a recebida antiga (sem recebimentos) entra pela data
 * do recebimento.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { lerPeriodo, periodoTela, type Periodo, type PeriodoTela } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { chaveDiaCivil } from "@/lib/fuso";
import { faixaDaColuna, FORNECEDOR_DA_CONTA, type Db } from "@/lib/financeiro/movimentos-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { noPeriodo, hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import {
  ROTULO_SEM_CONTA, SEM_CONTA, baixaDePagamento, baixaDeRecebimento, ladoBaixasDaUrl, montarBaixas,
  type AnaliseBaixas, type BaixaAnalise, type LadoBaixas,
} from "@/lib/financeiro/baixas";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDasBaixas } from "@/lib/financeiro/sigilo-folha";

const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null) => (c ? nomeExibido(c) : "");

/** As baixas do lado no período (antes do filtro de conta) */
export async function baixasDoPeriodo(
  empresaId: string, lado: LadoBaixas, periodo: Periodo, db: Db = prisma, semFolha = false,
): Promise<BaixaAnalise[]> {
  const naFaixa = faixaDaColuna(periodo);
  const contas = new Map((await db.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true } })).map((c) => [c.id, c.nome]));
  const nomeConta = (id: string | null) => (id ? contas.get(id) ?? ROTULO_SEM_CONTA : ROTULO_SEM_CONTA);
  const out: BaixaAnalise[] = [];
  /** Os pagamentos de folha que a pessoa não pode ver: viram uma linha por dia e conta */
  const pagosDaFolha = new Set<string>();
  if (lado === "receber") {
    const [recebimentos, antigas] = await Promise.all([
      db.contaReceberRecebimento.findMany({
        where: { empresaId, estornadoEm: null, contaReceber: { empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, ...naFaixa("data") },
        select: {
          id: true, valor: true, jurosMulta: true, multa: true, desconto: true, tarifa: true, data: true, formaPagamento: true, contaBancariaId: true,
          contaReceber: { select: { id: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
        },
      }),
      // A recebida antiga (antes dos recebimentos): a mesma regra do Realizado
      db.contaReceber.findMany({
        where: { empresaId, status: "RECEBIDO", valorRecebido: 0, excluidaEm: null, dataRecebimento: { not: null }, ...naFaixa("dataRecebimento") },
        select: { id: true, descricao: true, valor: true, dataRecebimento: true, formaPagamento: true, cliente: { select: { nome: true, nomeFantasia: true } } },
      }),
    ]);
    for (const r of recebimentos) {
      out.push({
        id: r.id, dia: chaveDiaCivil(r.data), contaBancariaId: r.contaBancariaId, contaNome: nomeConta(r.contaBancariaId),
        nome: nomeCliente(r.contaReceber.cliente), descricao: r.contaReceber.descricao, forma: r.formaPagamento,
        ...baixaDeRecebimento(r), href: hrefContaReceber(r.contaReceber.id),
      });
    }
    for (const c of antigas) {
      out.push({
        id: `a-${c.id}`, dia: chaveDiaCivil(c.dataRecebimento!), contaBancariaId: null, contaNome: ROTULO_SEM_CONTA,
        nome: nomeCliente(c.cliente), descricao: c.descricao, forma: c.formaPagamento ?? null,
        ...baixaDeRecebimento({ valor: c.valor }), href: hrefContaReceber(c.id),
      });
    }
  } else {
    const pagamentos = await db.pagamentoContaPagar.findMany({
      where: { ...PAGAMENTO_VALENDO, contaPagar: { empresaId, status: { not: "CANCELADO" } }, ...naFaixa("dataPagamento") },
      select: {
        id: true, valor: true, jurosMulta: true, multa: true, desconto: true, dataPagamento: true, formaPagamento: true, contaBancariaId: true, banco: true,
        contaPagar: { select: { id: true, descricao: true, ...FORNECEDOR_DA_CONTA } },
      },
    });
    const folha = await folhaOculta(empresaId, semFolha, db);
    for (const p of pagamentos) {
      if (folha.has(p.contaPagar.id)) pagosDaFolha.add(p.id);
      out.push({
        id: p.id, dia: chaveDiaCivil(p.dataPagamento), contaBancariaId: p.contaBancariaId,
        // O pagamento antigo sem conta guarda o nome do banco que foi digitado. A linha diz as duas coisas: ela entra em
        // "Sem conta informada" no filtro e no Por conta (só "Itaú" na linha parecia uma conta que a tabela não tinha)
        contaNome: p.contaBancariaId ? nomeConta(p.contaBancariaId) : p.banco?.trim() ? `${ROTULO_SEM_CONTA} (${p.banco.trim()})` : ROTULO_SEM_CONTA,
        nome: fornecedorDaConta(p.contaPagar).nome, descricao: p.contaPagar.descricao, forma: p.formaPagamento,
        ...baixaDePagamento(p), href: hrefDetalhePagar(p.contaPagar.id),
      });
    }
  }
  return juntarFolhaDasBaixas(out.filter((b) => noPeriodo(b.dia, periodo.dias)), pagosDaFolha);
}

export interface BaixasDaEmpresa extends AnaliseBaixas {
  periodo: PeriodoTela;
  /** As contas do filtro: as da empresa (ativas, e as inativas com baixa no período) e "Sem conta" quando há */
  contas: { id: string; nome: string }[];
  /** O nome da conta do filtro (para o Exportar) */
  nomeConta: string | null;
}

/** A análise do lado pedido (só entre os que a pessoa vê), no período da URL (o mês atual sem ele) e na conta da URL */
export async function baixasDaEmpresa(
  empresaId: string, sp: ParamsUrl, permitidos: readonly LadoBaixas[], agora: Date = new Date(), db: Db = prisma, semFolha = false,
): Promise<BaixasDaEmpresa> {
  const periodo = lerPeriodo(sp, agora);
  const lado = ladoBaixasDaUrl(um(sp.lado), permitidos);
  const [baixas, todas] = await Promise.all([
    baixasDoPeriodo(empresaId, lado, periodo, db, semFolha),
    db.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const comBaixa = new Set(baixas.map((b) => b.contaBancariaId ?? SEM_CONTA));
  const contas = [
    ...todas.filter((c) => c.ativo || comBaixa.has(c.id)).map((c) => ({ id: c.id, nome: c.nome })),
    ...(comBaixa.has(SEM_CONTA) ? [{ id: SEM_CONTA, nome: ROTULO_SEM_CONTA }] : []),
  ];
  const pedida = um(sp.conta) || null;
  const conta = pedida && contas.some((c) => c.id === pedida) ? pedida : null;
  const a = montarBaixas({ baixas, lado, conta });
  return { ...a, periodo: periodoTela(periodo), contas, nomeConta: conta ? contas.find((c) => c.id === conta)!.nome : null };
}

/** Os lados que a pessoa vê: os recebimentos com o Contas a receber, os pagamentos com o Contas a pagar (como a Relação de contas) */
export function ladosDasBaixas(u: { permissoes: Permissoes | null | undefined; role?: string }): LadoBaixas[] {
  return [
    ...(pode(u.permissoes, "financeiro", "contasReceber", u.role) ? (["receber"] as const) : []),
    ...(pode(u.permissoes, "financeiro", "visualizar", u.role) ? (["pagar"] as const) : []),
  ];
}
