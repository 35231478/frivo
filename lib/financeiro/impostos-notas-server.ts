/**
 * Impostos por nota no servidor (regras em impostos-notas.ts): as NFS-e autorizadas da empresa no período (pela data
 * da autorização), com a fatura de cada uma lida como a emissão a lê (os itens na ordem, o desconto e as alíquotas das
 * retenções). Sem período na URL, o mês de hoje (as guias são mensais). Permissão Financeiro › Fiscal.
 */
import type { Prisma } from "@prisma/client";
import { compararTexto } from "@/lib/ordem-texto";
import { prisma } from "@/lib/prisma";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { RETENCOES } from "@/lib/financeiro/retencoes";
import { SELECT_ITEM_RETENCAO } from "@/lib/financeiro/retencao-por-servico";
import {
  federaisDaNota, federaisPorItem, filtroIssDaUrl, montarImpostosNotas, situacaoNotaDaUrl, type Federais, type NotaImpostosEntrada,
} from "@/lib/financeiro/impostos-notas";

type Sp = Record<string, string | undefined>;
const ALIQUOTAS = Object.fromEntries(RETENCOES.map((r) => [r.campo, true])) as Record<(typeof RETENCOES)[number]["campo"], true>;

const SELECT_FATURA = {
  id: true, numero: true, avulsa: true, empresaId: true, valorTotal: true, valorLiquido: true, valorRetencoes: true, ...ALIQUOTAS,
  itens: { orderBy: { ordem: "asc" }, select: { id: true, ...SELECT_ITEM_RETENCAO } },
} as const satisfies Prisma.MedicaoSelect;

const federaisDaFatura = (m: Prisma.MedicaoGetPayload<{ select: typeof SELECT_FATURA }>) => federaisPorItem({
  valorTotal: Number(m.valorTotal), valorLiquido: Number(m.valorLiquido), valorRetencoes: Number(m.valorRetencoes),
  itens: m.itens.map((i) => ({ ...i, valorTotal: Number(i.valorTotal) })),
  retencoes: Object.fromEntries(RETENCOES.map((r) => [r.campo, m[r.campo] == null ? null : Number(m[r.campo])])),
});

/** As retenções federais de uma nota, para a tela dela: a mesma conta deste relatório. null = nota sem fatura */
export async function federaisDaNotaEmitida(empresaId: string, nota: { medicaoId: string | null; itens: readonly { medicaoItemId: string | null }[] }): Promise<Federais | null> {
  if (!nota.medicaoId) return null;
  const m = await prisma.medicao.findFirst({ where: { id: nota.medicaoId, empresaId }, select: SELECT_FATURA });
  return m && federaisDaNota(nota.itens.map((i) => i.medicaoItemId), federaisDaFatura(m));
}

export async function impostosNotasDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  // A situação da nota (Conta Azul): as autorizadas; ou as canceladas, com os impostos que levavam
  const situacao = situacaoNotaDaUrl(sp.situacao);
  const faixa = faixaDaColuna(periodo);
  // Todo o período: sem condição de data (um OR com o filtro vazio não acha nada)
  const datas = periodo.dias ? { OR: [faixa("autorizadaEm"), { AND: [{ autorizadaEm: null }, faixa("criadoEm")] }] } : {};
  const notas = await db.notaFiscal.findMany({
    where: { empresaId, status: situacao === "canceladas" ? "CANCELADO" : "CONCLUIDO", ...datas },
    orderBy: [{ autorizadaEm: "asc" }, { id: "asc" }],
    select: {
      id: true, numero: true, autorizadaEm: true, criadoEm: true, valorServicos: true, valorDesconto: true, aliquotaIss: true, issRetido: true,
      clienteId: true, tomadorNome: true, cliente: { select: { nome: true, nomeFantasia: true } },
      itens: { select: { medicaoItemId: true } },
      medicao: { select: SELECT_FATURA },
    },
  });
  // As federais de cada item, uma vez por fatura
  const porFatura = new Map<string, Map<string, Federais>>();
  const entradas: NotaImpostosEntrada[] = notas.map((n) => {
    const m = n.medicao && n.medicao.empresaId === empresaId ? n.medicao : null;
    let federais: Federais = { pis: 0, cofins: 0, ir: 0, csll: 0, inss: 0 };
    if (m) {
      if (!porFatura.has(m.id)) {
        porFatura.set(m.id, federaisDaFatura(m));
      }
      federais = federaisDaNota(n.itens.map((i) => i.medicaoItemId), porFatura.get(m.id)!);
    }
    return {
      id: n.id, numero: n.numero, dia: chaveDiaBR(n.autorizadaEm ?? n.criadoEm), clienteId: n.clienteId,
      cliente: nomeExibido(n.cliente),
      fatura: m ? { id: m.id, rotulo: rotuloMedicao(m) } : null,
      valorServicos: Number(n.valorServicos), valorDesconto: Number(n.valorDesconto), aliquotaIss: n.aliquotaIss == null ? null : Number(n.aliquotaIss),
      issRetido: n.issRetido, federais,
    };
  });
  const filtro = filtroIssDaUrl(sp.iss);
  // O filtro de cliente: só um cliente com nota no período (o id de outra empresa não acha nada)
  const clientes = [...new Map(entradas.map((e) => [e.clienteId, e.cliente])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => compararTexto(a.nome, b.nome));
  const cliente = clientes.find((c) => c.id === sp.cliente) ?? null;
  const escolhidas = cliente ? entradas.filter((e) => e.clienteId === cliente.id) : entradas;
  return { periodo: periodoTela(periodo), filtro, situacao, clientes, cliente, ...montarImpostosNotas(escolhidas, filtro) };
}
