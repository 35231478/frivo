/**
 * PROJETOS / OBRAS (O-4, PR C) — o dinheiro das medições no financeiro do sistema (nunca um segundo financeiro):
 *  - a medição APROVADA vira conta a receber (A_RECEBER) ligada à obra e à medição — duas contas quando a obra fatura
 *    materiais e serviços separados (a divisão do plano de recebimento, PR A) — com vencimento N dias depois da aprovação;
 *    a medição fica FATURADA. Sem nada a faturar (a entrada cobriu tudo), ela fica RECEBIDA de uma vez;
 *  - cancelar a medição desfaz as contas que ainda não andaram (sem recebimento, boleto vivo, nota fiscal, parcelamento);
 *  - a medição fica RECEBIDA quando todas as contas dela estão quitadas (lib/financeiro/parcelas-server › quitarOrigem) e
 *    volta a FATURADA no estorno (lib/financeiro/perda-estorno-server);
 *  - a RETENÇÃO retida nas medições é liberada numa conta a receber própria;
 *  - os números da obra (medido, a medir, faturado, recebido, retido) para a aba, o Resumo e a lista de projetos.
 */
import { round2 as r2 } from "@/lib/arredondar";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { reais } from "@/lib/projetos/planilha";
import { documentosDaCobranca, type Divisao, type Faturamento } from "@/lib/projetos/recebimento";
import { cancelarConta, motivoContaTravada, SELECT_CONTA, viva } from "@/lib/projetos/conta-prevista-server";
import {
  descricaoContaMedicao, retem, SITUACOES_QUE_RETEM, descricaoContaRetencao, podeFaturarMedicao, retencaoALiberar, tituloMedicao, vencimentoDaMedicao,
} from "@/lib/projetos/medicao";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO } from "@/lib/projetos/servidor";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { exigirMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
export interface Quem { usuarioId: string | null; usuarioNome: string }
const paraData = (s: string) => new Date(`${s}T00:00:00.000Z`);
const dataBR = (s: string) => s.split("-").reverse().join("/");

export const MSG_NAO_FATURA = "Só a medição aprovada pode ser faturada.";
export const MSG_SEM_RETENCAO = "Não há retenção a liberar.";

async function eventoMedicao(db: Db, empresaId: string, medicaoId: string, quem: Quem, acao: string, detalhes: string) {
  await db.projetoMedicaoEvento.create({ data: { empresaId, medicaoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao, detalhes } });
}
async function historico(db: Db, empresaId: string, projetoId: string, quem: Quem, detalhes: string) {
  await db.projetoHistorico.create({ data: { empresaId, projetoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao: "MEDICAO", detalhes: detalhes.slice(0, 4000) } });
}
const forma = (o: { faturamento: string; divisaoTipo: string | null; divisaoMateriais: Prisma.Decimal | number | null }) => ({
  faturamento: o.faturamento as Faturamento, divisaoTipo: o.divisaoTipo as Divisao | null, divisaoMateriais: o.divisaoMateriais === null ? null : Number(o.divisaoMateriais),
});

/* ───────── faturar: a aprovada vira conta a receber ───────── */

/**
 * A medição APROVADA vira conta(s) a receber e fica FATURADA (na mesma transação de quem aprovou). As contas levam a
 * obra, a medição e o documento (materiais ou serviços); o vencimento é o dia da aprovação mais os dias da obra.
 */
export function faturarMedicao(tx: Tx, empresaId: string, medicaoId: string, quem: Quem, agora = new Date()) {
  return recusaComo((m) => new ErroProjeto(null, m, 409), () => faturarMedicaoSemTrava(tx, empresaId, medicaoId, quem, agora));
}

async function faturarMedicaoSemTrava(tx: Tx, empresaId: string, medicaoId: string, quem: Quem, agora = new Date()) {
  const m = await tx.projetoMedicao.findFirst({
    where: { id: medicaoId, empresaId },
    select: {
      id: true, numero: true, situacao: true, valorLiquido: true, aprovadaEm: true, projetoId: true,
      projeto: { select: { numero: true, titulo: true, clienteId: true, faturamento: true, divisaoTipo: true, divisaoMateriais: true, valorFechado: true, medicaoDiasVencimento: true, cliente: { select: { cpfCnpj: true } } } },
      contas: { where: { status: { not: "CANCELADO" }, excluidaEm: null }, select: { id: true } },
    },
  });
  if (!m) throw new ErroProjeto(null, "Medição não encontrada. Atualize a página.", 404);
  if (!podeFaturarMedicao(m.situacao) || m.contas.length) throw new ErroProjeto(null, MSG_NAO_FATURA, 409);
  const o = m.projeto;
  const valor = Number(m.valorLiquido);
  const titulo = tituloMedicao(m.numero);
  // A entrada cobriu a medição inteira: nada a receber
  if (valor <= 0) {
    await tx.projetoMedicao.update({ where: { id: m.id }, data: { situacao: "RECEBIDA" } });
    await eventoMedicao(tx, empresaId, m.id, quem, "Recebida", "Nada a faturar: o desconto da entrada cobriu a medição.");
    return { contas: [] as { id: string; numero: string; valor: number; documento: string | null }[], vencimento: null };
  }
  // D-36 (decisão de 23/12): a receita entra na DRE no mês da APROVAÇÃO; o vencimento só diz quando se recebe
  const aprovacao = chaveDiaBR(m.aprovadaEm ?? agora);
  const vencimento = vencimentoDaMedicao(aprovacao, o.medicaoDiasVencimento);
  const docs = documentosDaCobranca(valor, forma(o), o.valorFechado === null ? null : Number(o.valorFechado));
  await exigirMesAberto(tx, empresaId, [aprovacao]);
  const contas: { id: string; numero: string; valor: number; documento: string | null }[] = [];
  for (const d of docs) {
    const numero = await proximoNumeroContaReceber(empresaId, tx);
    const c = await tx.contaReceber.create({
      data: {
        empresaId, clienteId: o.clienteId, clienteCnpj: o.cliente.cpfCnpj ?? null, numero, status: "A_RECEBER", valor: d.valor, dataVencimento: paraData(vencimento), dataCompetencia: paraData(aprovacao),
        descricao: descricaoContaMedicao(m.numero, d.documento, o), projetoId: m.projetoId, projetoMedicaoId: m.id, projetoDocumento: d.documento,
        categoriaId: await categoriaPadraoId(tx, empresaId, "OBRA"),
      },
      select: { id: true },
    });
    await registrarEventoCR({ empresaId, contaReceberId: c.id, tipo: "CRIADA", detalhe: `${titulo} aprovada da obra ${o.numero}`, usuarioId: quem.usuarioId }, tx);
    contas.push({ id: c.id, numero, valor: d.valor, documento: d.documento });
  }
  await tx.projetoMedicao.update({ where: { id: m.id }, data: { situacao: "FATURADA" } });
  const lista = contas.map((c) => `${c.numero}${c.documento === "MATERIAIS" ? " (materiais)" : c.documento === "SERVICO" ? " (serviços)" : ""} ${reais(c.valor)}`).join(", ");
  await eventoMedicao(tx, empresaId, m.id, quem, "Faturou", `Conta a receber ${lista}, vence em ${dataBR(vencimento)}.`);
  await historico(tx, empresaId, m.projetoId, quem, `${titulo} faturada: ${lista}, vence em ${dataBR(vencimento)}.`);
  return { contas, vencimento };
}

/** "Faturar" a aprovada antes das contas (a rota do escritório) */
export async function faturarAprovada(empresaId: string, projetoId: string, medicaoId: string, quem: Quem) {
  return prisma.$transaction(async (tx) => {
    const m = await tx.projetoMedicao.findFirst({ where: { id: medicaoId, projetoId, empresaId }, select: { id: true, projeto: { select: { ativo: true } } } });
    if (!m) throw new ErroProjeto(null, "Medição não encontrada. Atualize a página.", 404);
    if (!m.projeto.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-medicao:${projetoId}`}))`;
    return faturarMedicao(tx, empresaId, medicaoId, quem);
  });
}

/* ───────── cancelar: desfazer as contas ───────── */

/**
 * Antes de cancelar a medição: as contas dela que ainda não andaram são canceladas; a que andou (recebida, com
 * recebimento parcial, boleto vivo, nota fiscal, parcelada, renegociada, em perda) recusa o cancelamento. A retenção
 * dela que já foi liberada em conta também recusa (o liberado passaria do retido).
 */
export function desfazerContasDaMedicao(tx: Tx, empresaId: string, medicaoId: string, motivo: string, quem: Quem) {
  return recusaComo((m) => new ErroProjeto(null, m, 409), () => desfazerContasDaMedicaoSemTrava(tx, empresaId, medicaoId, motivo, quem));
}

async function desfazerContasDaMedicaoSemTrava(tx: Tx, empresaId: string, medicaoId: string, motivo: string, quem: Quem) {
  const m = await tx.projetoMedicao.findFirst({
    where: { id: medicaoId, empresaId },
    select: { numero: true, projetoId: true, retencaoValor: true, situacao: true, contas: { where: { empresaId }, select: SELECT_CONTA } },
  });
  if (!m) return [];
  const vivas = m.contas.filter(viva);
  for (const c of vivas) {
    const t = motivoContaTravada(c);
    if (t) throw new ErroProjeto(null, `A conta ${c.numero} desta medição não pode ser desfeita: ${t}`, 409);
  }
  const retencao = Number(m.retencaoValor);
  if (retencao > 0 && retem(m.situacao)) {
    const { retido, liberado } = await retencaoDaObra(tx, empresaId, m.projetoId);
    if (r2(retido - retencao) < r2(liberado) - 0.005) throw new ErroProjeto(null, `A retenção desta medição (${reais(retencao)}) já foi liberada em conta a receber. Cancele a conta da liberação antes.`, 409);
  }
  const uid = quem.usuarioId ?? "";
  for (const c of vivas) await cancelarConta(tx, empresaId, c.id, `${tituloMedicao(m.numero)} cancelada: ${motivo}`.slice(0, 500), uid);
  return vivas.map((c) => c.numero);
}

/* ───────── a retenção ───────── */

/** Retido (nas medições aprovadas, faturadas e recebidas) e liberado (nas contas vivas da liberação) */
export async function retencaoDaObra(db: Db, empresaId: string, projetoId: string) {
  const [ret, lib] = await Promise.all([
    db.projetoMedicao.aggregate({ where: { projetoId, empresaId, situacao: { in: [...SITUACOES_QUE_RETEM] } }, _sum: { retencaoValor: true } }),
    db.contaReceber.aggregate({ where: { projetoId, empresaId, projetoRetencao: true, lancamentoId: null, excluidaEm: null, status: { not: "CANCELADO" } }, _sum: { valor: true } }),
  ]);
  return { retido: r2(Number(ret._sum.retencaoValor ?? 0)), liberado: r2(Number(lib._sum.valor ?? 0)) };
}

/** Libera o retido que ainda não virou conta: conta(s) a receber da retenção, na divisão da obra, no vencimento escolhido */
export function liberarRetencao(empresaId: string, projetoId: string, vencimento: string, quem: Quem) {
  return recusaComo((m) => new ErroProjeto(null, m, 409), () => liberarRetencaoSemTrava(empresaId, projetoId, vencimento, quem));
}

async function liberarRetencaoSemTrava(empresaId: string, projetoId: string, vencimento: string, quem: Quem) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-medicao:${projetoId}`}))`;
    const o = await tx.projeto.findFirst({
      where: { id: projetoId, empresaId },
      select: { ativo: true, numero: true, titulo: true, clienteId: true, faturamento: true, divisaoTipo: true, divisaoMateriais: true, valorFechado: true, cliente: { select: { cpfCnpj: true } } },
    });
    if (!o) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
    if (!o.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const { retido, liberado } = await retencaoDaObra(tx, empresaId, projetoId);
    const valor = retencaoALiberar(retido, liberado);
    if (valor <= 0) throw new ErroProjeto(null, MSG_SEM_RETENCAO, 409);
    const docs = documentosDaCobranca(valor, forma(o), o.valorFechado === null ? null : Number(o.valorFechado));
    await exigirMesAberto(tx, empresaId, [vencimento]);
    const numeros: string[] = [];
    for (const d of docs) {
      const numero = await proximoNumeroContaReceber(empresaId, tx);
      const c = await tx.contaReceber.create({
        data: {
          empresaId, clienteId: o.clienteId, clienteCnpj: o.cliente.cpfCnpj ?? null, numero, status: "A_RECEBER", valor: d.valor, dataVencimento: paraData(vencimento),
          descricao: descricaoContaRetencao(d.documento, o), projetoId, projetoRetencao: true, projetoDocumento: d.documento,
          categoriaId: await categoriaPadraoId(tx, empresaId, "OBRA"),
        },
        select: { id: true },
      });
      await registrarEventoCR({ empresaId, contaReceberId: c.id, tipo: "CRIADA", detalhe: `Liberação da retenção da obra ${o.numero}`, usuarioId: quem.usuarioId }, tx);
      numeros.push(`${numero} ${reais(d.valor)}`);
    }
    await historico(tx, empresaId, projetoId, quem, `Retenção liberada: ${numeros.join(", ")}, vence em ${dataBR(vencimento)}.`);
    return { valor, contas: numeros };
  });
}

/* ───────── os números da obra ───────── */

export interface FinanceiroMedicoes {
  contratado: number; medido: number; aMedir: number; faturado: number; recebido: number; retido: number; retencaoLiberada: number; retencaoALiberar: number;
}

/**
 * Os números das medições de cada obra: contratado (a planilha do contrato, ou o valor das etapas, na base das medições),
 * medido (o bruto das que contam), a medir, faturado (o líquido das faturadas e recebidas), recebido (os recebimentos
 * das contas das medições e da liberação da retenção, sem os estornados) e retido (das aprovadas, faturadas e recebidas;
 * liberado e a liberar).
 */
export async function financeiroDasObras(empresaId: string, ids: readonly string[]): Promise<Map<string, FinanceiroMedicoes>> {
  const out = new Map<string, FinanceiroMedicoes>();
  if (!ids.length) return out;
  const lista = [...ids];
  const daObra: Prisma.ContaReceberWhereInput = {
    OR: [
      { projetoId: { in: lista }, OR: [{ projetoMedicaoId: { not: null } }, { projetoRetencao: true }] },
      { lancamento: { projetoId: { in: lista }, OR: [{ projetoMedicaoId: { not: null } }, { projetoRetencao: true }] } },
    ],
  };
  const [medicoes, itens, etapas, recebimentos, liberadas, renegociadas] = await Promise.all([
    prisma.projetoMedicao.findMany({ where: { empresaId, projetoId: { in: lista }, situacao: { not: "CANCELADA" } }, select: { projetoId: true, numero: true, base: true, situacao: true, valorBruto: true, valorLiquido: true, retencaoValor: true }, orderBy: { numero: "asc" } }),
    prisma.projetoItem.findMany({ where: { empresaId, projetoId: { in: lista }, planilha: "CONTRATO" }, select: { projetoId: true, quantidade: true, valorUnitario: true } }),
    prisma.projetoEtapa.findMany({ where: { empresaId, projetoId: { in: lista }, valor: { gt: 0 } }, select: { projetoId: true, valor: true } }),
    prisma.contaReceberRecebimento.findMany({
      where: { empresaId, estornadoEm: null, contaReceber: daObra },
      select: { valor: true, contaReceber: { select: { projetoId: true, lancamento: { select: { projetoId: true } } } } },
    }),
    prisma.contaReceber.groupBy({ by: ["projetoId"], where: { empresaId, projetoId: { in: lista }, projetoRetencao: true, lancamentoId: null, excluidaEm: null, status: { not: "CANCELADO" } }, _sum: { valor: true } }),
    // Caçada 29ª volta: o dinheiro da conta renegociada entra na conta nova, que não é da obra
    prisma.contaReceber.findMany({ where: { AND: [{ empresaId, status: "RENEGOCIADO", excluidaEm: null }, daObra] }, select: { id: true, status: true, projetoId: true, lancamento: { select: { projetoId: true } } } }),
  ]);
  const pelaRenegociacao = await recebidoPelaRenegociacao(prisma, empresaId, renegociadas);
  const soma = (m: Map<string, number>, k: string, v: number) => m.set(k, r2((m.get(k) ?? 0) + v));
  const planilha = new Map<string, number>(), valorEtapas = new Map<string, number>(), recebido = new Map<string, number>();
  for (const i of itens) soma(planilha, i.projetoId, r2(Number(i.quantidade) * Number(i.valorUnitario)));
  for (const e of etapas) soma(valorEtapas, e.projetoId, Number(e.valor));
  for (const r of recebimentos) { const p = r.contaReceber.projetoId ?? r.contaReceber.lancamento?.projetoId; if (p) soma(recebido, p, Number(r.valor)); }
  for (const c of renegociadas) { const p = c.projetoId ?? c.lancamento?.projetoId; if (p) soma(recebido, p, pelaRenegociacao.get(c.id)?.recebido ?? 0); }
  for (const id of lista) {
    const ms = medicoes.filter((m) => m.projetoId === id);
    const base = ms[0]?.base ?? ((planilha.get(id) ?? 0) > 0 ? "PLANILHA" : "ETAPAS");
    const contratado = base === "PLANILHA" ? planilha.get(id) ?? 0 : valorEtapas.get(id) ?? 0;
    const medido = r2(ms.reduce((s, m) => s + Number(m.valorBruto), 0));
    const retido = r2(ms.filter((m) => retem(m.situacao)).reduce((s, m) => s + Number(m.retencaoValor), 0));
    const liberado = r2(Number(liberadas.find((l) => l.projetoId === id)?._sum.valor ?? 0));
    out.set(id, {
      contratado, medido, aMedir: Math.max(0, r2(contratado - medido)),
      faturado: r2(ms.filter((m) => m.situacao === "FATURADA" || m.situacao === "RECEBIDA").reduce((s, m) => s + Number(m.valorLiquido), 0)),
      recebido: recebido.get(id) ?? 0, retido, retencaoLiberada: liberado, retencaoALiberar: retencaoALiberar(retido, liberado),
    });
  }
  return out;
}

/** As contas de cada medição (a tela da medição): número, situação, valor, recebido e o documento */
export async function contasDasMedicoes(empresaId: string, medicaoIds: readonly string[]) {
  if (!medicaoIds.length) return new Map<string, ContaDaMedicao[]>();
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId, projetoMedicaoId: { in: [...medicaoIds] }, excluidaEm: null },
    orderBy: [{ criadoEm: "asc" }, { numero: "asc" }],
    select: { id: true, numero: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, projetoDocumento: true, projetoMedicaoId: true,
      parcelas: { where: { excluidaEm: null }, select: { id: true, status: true, valorRecebido: true } } },
  });
  const renegociado = await recebidoPelaRenegociacao(prisma, empresaId, contas.flatMap((c) => [c, ...c.parcelas]));
  const out = new Map<string, ContaDaMedicao[]>();
  for (const c of contas) {
    const l = out.get(c.projetoMedicaoId!) ?? [];
    l.push({
      id: c.id, numero: c.numero, status: c.status, valor: Number(c.valor), documento: c.projetoDocumento,
      recebido: r2([c, ...c.parcelas].reduce((s, x) => s + Number(x.valorRecebido) + (renegociado.get(x.id)?.recebido ?? 0), 0)),
      vencimento: c.dataVencimento ? c.dataVencimento.toISOString().slice(0, 10) : null,
    });
    out.set(c.projetoMedicaoId!, l);
  }
  return out;
}
export interface ContaDaMedicao { id: string; numero: string; status: string; valor: number; recebido: number; documento: string | null; vencimento: string | null }
