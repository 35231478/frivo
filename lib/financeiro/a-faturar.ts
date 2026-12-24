/**
 * "A faturar" (Opção A, P3) — a nova fonte da previsão dos orçamentos, sem tabela nova.
 *
 * Desde a P2 a aprovação não cria mais conta a receber: o orçamento APROVADO fica "a faturar" até o
 * "Faturar" (a cobrança nasce na fatura/medição). Para o painel não perder esse dinheiro, a previsão
 * passa a vir daqui:
 *  - orçamentos COMUM APROVADOS com SALDO a faturar = totalGeral − já faturado. Desde o faturamento
 *    parcial (P5) o "já faturado" é a soma das faturas avulsas vivas ligadas ao orçamento (direto ou pela
 *    OS gerada); uma medição de contrato/manual viva cobre tudo (faturamentoDaOrigem);
 *  - transição segura: orçamento que ainda tem a conta Prevista antiga (criada na aprovação antes da
 *    Opção A) NÃO entra — ela já está no Contas a Receber; contar os dois seria contar em dobro;
 *  - o orçamento que virou obra: o que a obra já lançou no Contas a Receber sai do saldo (lib/projetos/obra-que-cobra-server);
 *  - mês da previsão: a previsão de conclusão da OS gerada do orçamento; sem OS (ou sem previsão),
 *    o mês corrente (D2: "para faturar agora"). Previsão já passada e ainda não faturado também cai
 *    no mês corrente — o dinheiro continua a faturar, não some num mês que já passou.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, partesBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { faturamentoDaOrigem, orcamentosComFatura } from "@/lib/faturamento-os";
import { obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";
import { FILTRO_A_FATURAR } from "@/lib/orcamentos/ciclo";

export interface ItemAFaturar {
  orcamentoId: string; codigo: string; nome: string; clienteNome: string;
  valor: number;
  /** Mês da previsão, "AAAA-MM" (Brasília) */
  mes: string;
  /** De onde veio o mês: previsão de conclusão da OS gerada, ou o mês corrente */
  origemMes: "OS" | "MES_CORRENTE";
  osNumero: string | null;
}

/** "AAAA-MM" de um instante, no calendário de Brasília */
export function chaveMesBR(d: Date | string) {
  const p = partesBR(d);
  return `${p.ano}-${String(p.mes + 1).padStart(2, "0")}`;
}

/**
 * Mês da previsão de um orçamento a faturar (regra pura): a previsão de conclusão da OS gerada
 * (OS viva); sem ela — ou se já passou — o mês corrente.
 */
export function mesDaPrevisao(os: { previsaoConclusao: Date | string | null; prazoExecucao?: Date | string | null; status: string } | null, agora = new Date()): { mes: string; origem: ItemAFaturar["origemMes"] } {
  const atual = chaveMesBR(agora);
  // Quando o serviço deve ficar pronto: a data prevista (agenda) ou, sem ela, o prazo de execução.
  // Gravada como DIA (meia-noite UTC), o mês se lê do próprio dia; gravada com hora, vale o dia dela
  // em Brasília — `chaveDiaCivil` trata os dois casos (o dia 1º não cai no mês anterior).
  const quando = os?.previsaoConclusao ?? os?.prazoExecucao;
  if (os && os.status !== "CANCELADA" && quando) {
    const m = chaveDiaCivil(quando).slice(0, 7);
    if (m >= atual) return { mes: m, origem: "OS" };
  }
  return { mes: atual, origem: "MES_CORRENTE" };
}

/**
 * Todos os orçamentos a faturar da empresa (com o mês de cada um). `so.osId`: só os que esta OS atende (o que a gerou e
 * os vinculados), contando também os que ainda têm a Prevista antiga, porque ali interessa o orçamento, e não a soma.
 */
export async function itensAFaturar(empresaId: string, agora = new Date(), so?: { osId: string }): Promise<ItemAFaturar[]> {
  const candidatos = await prisma.orcamento.findMany({
    where: {
      empresaId, tipo: "COMUM", status: "APROVADO",
      // transição: quem ainda tem a Prevista antiga (conta sem medição) já está no Contas a Receber; a conta de uma
      // fatura (parcial) tem medição e não tira o saldo da previsão
      contasReceber: { none: { status: so ? { notIn: ["CANCELADO", "PREVISTO"] } : { not: "CANCELADO" }, excluidaEm: null, medicaoId: null } },
      ...(so && { OR: [{ osGerada: { is: { id: so.osId } } }, { ordensServico: { some: { ordemServicoId: so.osId } } }] }),
    },
    select: {
      id: true, codigo: true, nome: true, totalGeral: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      osGerada: { select: { numero: true, chamadoNumero: true, previsaoConclusao: true, prazoExecucao: true, status: true } },
    },
    orderBy: { codigo: "asc" },
  });
  // Sem fatura nenhuma, o saldo é o total: só quem tem fatura é conferido um a um
  const ids = candidatos.map((o) => o.id);
  const [comFatura, comObra] = await Promise.all([orcamentosComFatura(ids), obrasQueCobram(empresaId, ids)]);
  const itens: ItemAFaturar[] = [];
  for (const o of candidatos) {
    const total = Number(o.totalGeral);
    if (total <= 0) continue;
    // P5: só o saldo não faturado entra na previsão (zero = já faturado por inteiro)
    const saldo = comFatura.has(o.id) ? (await faturamentoDaOrigem(prisma, { orcamentoId: o.id }, total)).saldo : Math.round(total * 100) / 100;
    const valor = Math.round((saldo - (comObra.get(o.id)?.cobrado ?? 0)) * 100) / 100;
    if (valor <= 0) continue;
    const { mes, origem } = mesDaPrevisao(o.osGerada, agora);
    itens.push({
      orcamentoId: o.id, codigo: o.codigo, nome: o.nome, clienteNome: nomeExibido(o.cliente),
      valor, mes, origemMes: origem, osNumero: o.osGerada ? o.osGerada.chamadoNumero ?? o.osGerada.numero : null,
    });
  }
  return itens;
}

/**
 * `?faturar=1` na lista (e no Exportar) de orçamentos: os mesmos orçamentos do "A faturar" do Painel financeiro, pela
 * mesma função (itensAFaturar), para a lista e o número baterem. Sem o filtro na URL, null.
 */
export async function condListaAFaturar(empresaId: string, sp: { faturar?: string }, agora = new Date()) {
  if (sp.faturar !== FILTRO_A_FATURAR) return null;
  return { id: { in: (await itensAFaturar(empresaId, agora)).map((i) => i.orcamentoId) } };
}

/** Todos os orçamentos a faturar, sem recorte de mês: valor e quantidade (o "A faturar" do Painel financeiro) */
export async function totalAFaturar(empresaId: string, agora = new Date()) {
  const itens = await itensAFaturar(empresaId, agora);
  return { valor: Math.round(itens.reduce((s, i) => s + i.valor, 0) * 100) / 100, quantidade: itens.length };
}

/** A faturar num período de meses ("AAAA-MM", inclusive): soma, quantidade e os orçamentos */
export async function aFaturar(empresaId: string, periodo: { de: string; ate: string }, agora = new Date()) {
  const itens = (await itensAFaturar(empresaId, agora)).filter((i) => i.mes >= periodo.de && i.mes <= periodo.ate);
  return { valor: Math.round(itens.reduce((s, i) => s + i.valor, 0) * 100) / 100, qtd: itens.length, itens };
}
