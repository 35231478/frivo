/**
 * O mês fechado do financeiro, no servidor (regras em mes-fechado.ts). Só da empresa.
 *
 *  - `mesesFechados`: os meses que não mudam mais.
 *  - `exigirMesAberto`: para a conta que nasce, pelo dia da competência dela. A tela e a planilha, que mostram o aviso
 *    antes de gravar, dizem os meses que a pessoa viu (`aceitos`) e a conta entra; os outros módulos são recusados.
 *  - `comMesAberto`: para tudo que mexe em conta que já existe. Tira a foto do que as contas do escopo valem na
 *    competência, roda a gravação e confere de novo: se um mês fechado mudou, recusa, e a transação volta inteira. É por
 *    isso que PRECISA rodar dentro da transação da gravação.
 *
 * Todo arquivo que grava conta a pagar ou a receber passa por aqui ou está na lista de isentos, com o motivo
 * (tests/unit/mes-fechado-cobertura.test.ts).
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { RECUPERACAO_POSTERIOR } from "@/lib/financeiro/perda-estorno";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { diaDaDespesa, diaDaReceita } from "@/lib/financeiro/competencia";
import { encargosDaRenegociacao, encargosDoPagamento, encargosDoRecebimento, valorDoLancamentoPagar, type ParteEncargo } from "@/lib/financeiro/encargos-baixa";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import {
  MSG_MES_EM_ANDAMENTO, MSG_MOTIVO_REABRIR, mesesMexidos, msgBaixaEmMesFechado, msgCompetenciaMantida, msgJaFechado, msgMesFechado, msgNaoFechado, situacaoDoMes,
  type AcaoFechamento, type AtoFechamento, type FotoDaCompetencia, type SituacaoDoMes,
} from "@/lib/financeiro/mes-fechado";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { diasDaCompetencia } from "@/lib/financeiro/renegociacao-competencia-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** A gravação mudaria um mês fechado (409). `extra` leva o código e os meses para a tela */
export class ErroMesFechado extends ErroConta {
  constructor(public meses: string[], mensagem = msgMesFechado(meses), extra: Record<string, unknown> = {}) { super(409, mensagem, { codigo: "MES_FECHADO", meses, ...extra }); }
}

/* ───────── Quais meses estão fechados ───────── */

/** Os atos de cada mês: fechar e reabrir à mão, e o pacote que o contador recebeu depois de o mês terminar */
async function atosPorMes(empresaId: string, db: Db, mes?: string): Promise<Map<string, AtoFechamento[]>> {
  const [envios, atos] = await Promise.all([
    db.pacoteContadorEnvio.findMany({
      where: { empresaId, situacao: { in: ["ENVIADO", "PARCIAL"] }, ...(mes && { competencia: mes }) },
      select: { competencia: true, criadoEm: true, enviadoPorNome: true },
    }),
    db.financeiroFechamento.findMany({
      where: { empresaId, ...(mes && { competencia: mes }) },
      select: { competencia: true, acao: true, motivo: true, usuarioNome: true, criadoEm: true },
    }),
  ]);
  const meses = new Map<string, AtoFechamento[]>();
  const juntar = (m: string, a: AtoFechamento) => meses.set(m, [...(meses.get(m) ?? []), a]);
  // O pacote enviado com o mês em andamento não fecha o mês
  for (const e of envios) if (chaveDiaBR(e.criadoEm).slice(0, 7) > e.competencia) juntar(e.competencia, { acao: "FECHAR", em: e.criadoEm.toISOString(), quem: e.enviadoPorNome, envio: true });
  for (const a of atos) juntar(a.competencia, { acao: a.acao as AcaoFechamento, em: a.criadoEm.toISOString(), quem: a.usuarioNome, motivo: a.motivo });
  return meses;
}

/** Os meses fechados ("AAAA-MM") */
export async function mesesFechados(empresaId: string, db: Db = prisma): Promise<Set<string>> {
  return new Set([...(await atosPorMes(empresaId, db))].filter(([mes, atos]) => situacaoDoMes(mes, atos).fechado).map(([mes]) => mes));
}

export async function situacaoDoMesDaEmpresa(empresaId: string, mes: string, db: Db = prisma): Promise<SituacaoDoMes> {
  return situacaoDoMes(mes, (await atosPorMes(empresaId, db, mes)).get(mes) ?? []);
}

/* ───────── Fechar e reabrir ───────── */

const chaveDaTrava = (empresaId: string) => `fechamento-do-mes:${empresaId}`;

/** Fecha ou reabre o mês. Uma trava por empresa: espera as gravações em curso e não registra o mesmo ato duas vezes */
export async function mudarFechamento(
  p: { empresaId: string; mes: string; acao: AcaoFechamento; motivo?: string | null; usuarioId: string; usuarioNome: string }, agora = new Date(),
): Promise<SituacaoDoMes> {
  const motivo = p.motivo?.trim().slice(0, 300) || null;
  if (p.acao === "FECHAR" && p.mes >= chaveHojeBR(0, agora).slice(0, 7)) throw new ErroConta(400, MSG_MES_EM_ANDAMENTO);
  if (p.acao === "REABRIR" && !motivo) throw new ErroConta(400, MSG_MOTIVO_REABRIR);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chaveDaTrava(p.empresaId)}))`;
    const atual = await situacaoDoMesDaEmpresa(p.empresaId, p.mes, tx);
    if (p.acao === "FECHAR" && atual.fechado) throw new ErroConta(409, msgJaFechado(p.mes));
    if (p.acao === "REABRIR" && !atual.fechado) throw new ErroConta(409, msgNaoFechado(p.mes));
    await tx.financeiroFechamento.create({
      data: { empresaId: p.empresaId, competencia: p.mes, acao: p.acao, motivo, usuarioId: p.usuarioId, usuarioNome: p.usuarioNome, criadoEm: agora },
    });
    return situacaoDoMesDaEmpresa(p.empresaId, p.mes, tx);
  }, { timeout: 20_000 });
}

/* ───────── A conta que nasce ───────── */

/** No corpo da Nova receita e da Nova despesa: os meses fechados que o aviso da tela mostrou */
export const mesesFechadosVistosSchema = z.array(z.string().regex(/^\d{4}-\d{2}$/)).max(200).optional();

/** Os meses fechados, com a trava que impede o mês de fechar no meio desta gravação (vale até o fim da transação) */
async function fechadosParaGravar(tx: Db, empresaId: string): Promise<Set<string>> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${chaveDaTrava(empresaId)}))`;
  return mesesFechados(empresaId, tx);
}

/** Os meses fechados em que a conta nova pode entrar: os que a tela avisou. "TODOS": a planilha, que avisa na conferência */
export type MesesAceitos = readonly string[] | "TODOS";

/**
 * Recusa a conta nova que cairia num mês fechado. `dias`: o dia da competência de cada uma (vazio = hoje). `aceitos`: só
 * a criação pela tela e pela planilha; quem não mostra o aviso não manda, e a recusa vale.
 */
export async function exigirMesAberto(tx: Db, empresaId: string, dias: readonly (Date | string | null | undefined)[], aceitos: MesesAceitos = []): Promise<void> {
  const fechados = await fechadosParaGravar(tx, empresaId);
  if (!fechados.size) return;
  if (aceitos === "TODOS") return;
  const meses = dias.map((d) => (d ? chaveDiaCivil(d) : chaveHojeBR()).slice(0, 7)).filter((m) => fechados.has(m) && !aceitos.includes(m));
  if (!meses.length) return;
  const unicos = [...new Set(meses)].sort();
  // `lancamento`: a Nova receita e a Nova despesa mostram o aviso e salvam de novo
  throw new ErroMesFechado(unicos, msgMesFechado(unicos), { lancamento: true });
}

/** Recusa o pagamento ou o recebimento com data dentro de um mês fechado. O que o banco comprova não passa por aqui */
export async function exigirBaixaEmMesAberto(tx: Db, empresaId: string, data: Date): Promise<void> {
  const mes = chaveDiaCivil(data).slice(0, 7);
  if ((await fechadosParaGravar(tx, empresaId)).has(mes)) throw new ErroMesFechado([mes], msgBaixaEmMesFechado(mes));
}

/* ───────── A conta que já existe ───────── */

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const RATEIO = { select: { categoriaId: true, valor: true, centros: { select: { centroCustoId: true, valor: true } } } } as const;
type Rateios = { categoriaId: string; valor: unknown; centros: { centroCustoId: string; valor: unknown }[] }[];
const doRateio = (r: Rateios) => r.map((l) => [l.categoriaId, cent(l.valor), ...l.centros.map((c) => `${c.centroCustoId}:${cent(c.valor)}`).sort()].join("+")).sort();
const dosEncargos = (e: ParteEncargo[]) => e.map((p) => `${p.operacao}:${cent(p.valor)}`).join(",");

const COBRANCA = {
  id: true, lancamentoId: true, status: true, valor: true, valorRecebido: true, excluidaEm: true, perdaEm: true, valorPerda: true, competenciaRenegociacao: true,
  recebimentos: { where: { estornadoEm: null }, select: { id: true, data: true, origem: true, valor: true, jurosMulta: true, multa: true, desconto: true, tarifa: true } },
} as const;

/** `dia`: a competência de quem não tem data própria (conta pelo vencimento) */
type Foto = Map<string, { mes: string; valor: string; livre?: true; dia?: string }>;

async function fotoDoReceber(tx: Db, empresaId: string, ids: readonly string[], foto: Foto) {
  if (!ids.length) return;
  const contas = await tx.contaReceber.findMany({
    where: { id: { in: [...ids] }, empresaId },
    select: {
      ...COBRANCA, clienteId: true, categoriaId: true, categoria: true, centroCustoId: true, valorRetencoes: true,
      dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true, renegJuros: true, renegMulta: true, renegDesconto: true,
      rateios: RATEIO, parcelas: { select: COBRANCA }, _count: { select: { renegociadas: true } },
    },
  });
  const deRenegociacao: { id: string; lancamentoId: string | null; valor: string }[] = [];
  for (const c of contas) {
    const vale = (x: { status: string; excluidaEm: Date | null }) => !x.excluidaEm && x.status !== "CANCELADO";
    const parcelas = c.parcelas.filter(vale);
    const cobrancas = (c.status === "PARCELADO" ? parcelas : [c]).filter(vale);
    const renegociacao = c._count.renegociadas > 0;
    // O saldo renegociado saiu do mês original e conta na data da renegociação
    const saiu = cobrancas.filter((x) => x.status === "RENEGOCIADO" && x.competenciaRenegociacao);
    const saldo = (x: { valor: unknown; valorRecebido: unknown }) => cent(x.valor) - cent(x.valorRecebido);
    if (vale(c) && !renegociacao && cobrancas.length) {
      foto.set(`r:${c.id}`, {
        mes: diaDaReceita(c).slice(0, 7), ...(!c.dataCompetencia && { dia: diaDaReceita(c) }),
        valor: JSON.stringify([cobrancas.reduce((s, x) => s + cent(x.valor), 0), saiu.reduce((s, x) => s + saldo(x), 0), cent(c.valorRetencoes), c.clienteId, c.categoriaId ?? c.categoria, c.centroCustoId, doRateio(c.rateios)]),
      });
    }
    if (vale(c) && renegociacao) {
      const encargos = dosEncargos(encargosDaRenegociacao(c));
      if (encargos) foto.set(`g:${c.id}`, { mes: chaveDiaBR(c.criadoEm).slice(0, 7), valor: encargos });
    }
    for (const x of saiu) {
      foto.set(`n:${x.id}`, { mes: chaveDiaCivil(x.competenciaRenegociacao!).slice(0, 7), valor: String(saldo(x)) });
      if (renegociacao) deRenegociacao.push({ id: x.id, lancamentoId: x.lancamentoId, valor: String(saldo(x)) });
    }
    for (const x of cobrancas) {
      // A perda inteira no mês dela; o que foi recuperado depois do fechamento, no mês do recebimento (perdas-dre-server)
      const recuperado = x.perdaEm ? x.recebimentos.filter((r) => r.origem === RECUPERACAO_POSTERIOR) : [];
      const perdido = recuperado.reduce((s, r) => s + cent(r.valor), x.status === "PERDA" ? cent(x.valorPerda) : 0);
      if (x.perdaEm && perdido) foto.set(`p:${x.id}`, { mes: chaveDiaBR(x.perdaEm).slice(0, 7), valor: String(perdido) });
      for (const r of recuperado) foto.set(`v:${r.id}`, { mes: chaveDiaCivil(r.data).slice(0, 7), valor: String(cent(r.valor)) });
      for (const r of x.recebimentos) {
        const encargos = dosEncargos(encargosDoRecebimento(r));
        // O que o banco avisou que recebeu sempre entra: o dinheiro já está na conta
        if (encargos) foto.set(`e:${r.id}`, { mes: chaveDiaCivil(r.data).slice(0, 7), valor: encargos, ...(r.origem === "BOLETO" && { livre: true as const }) });
      }
    }
  }
  // Renegociada de novo: o saldo saiu dos dias em que a renegociação anterior contava
  if (deRenegociacao.length) {
    const dias = await diasDaCompetencia(tx, empresaId, deRenegociacao);
    for (const x of deRenegociacao) for (const d of dias.get(x.id) ?? []) foto.set(`s:${x.id}:${d}`, { mes: d.slice(0, 7), valor: x.valor });
  }
}

async function fotoDoPagar(tx: Db, empresaId: string, ids: readonly string[], foto: Foto) {
  if (!ids.length) return;
  const PARCELA = {
    id: true, status: true, valorTotal: true,
    pagamentos: { where: PAGAMENTO_VALENDO, select: { id: true, dataPagamento: true, jurosMulta: true, multa: true, desconto: true } },
  } as const;
  const contas = await tx.contaPagar.findMany({
    where: { id: { in: [...ids] }, empresaId },
    select: {
      ...PARCELA, lancamentoId: true, fornecedorId: true, fornecedor: true, tecnicoId: true, categoriaId: true, centroCustoId: true, projetoId: true,
      dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true, rateios: RATEIO, parcelas: { select: PARCELA },
    },
  });
  for (const c of contas) {
    const valem = (c.parcelas.length ? c.parcelas : [c]).filter((x) => x.status !== "CANCELADO");
    if (!valem.length) continue;
    foto.set(`c:${c.id}`, {
      mes: diaDaDespesa(c).slice(0, 7), ...(!c.dataCompetencia && { dia: diaDaDespesa(c) }),
      valor: JSON.stringify([valem.reduce((s, x) => s + cent(valorDoLancamentoPagar(x)), 0), c.fornecedorId ?? c.fornecedor, c.tecnicoId, c.categoriaId, c.centroCustoId, c.projetoId, doRateio(c.rateios)]),
    });
    for (const x of valem) for (const p of x.pagamentos) {
      const encargos = dosEncargos(encargosDoPagamento(p));
      if (encargos) foto.set(`e:${p.id}`, { mes: chaveDiaCivil(p.dataPagamento).slice(0, 7), valor: encargos });
    }
  }
}

/** As contas que a gravação pode mudar: um filtro de cada lista (o lançamento parcelado entra inteiro) */
export interface EscopoDaGravacao { receber?: Prisma.ContaReceberWhereInput; pagar?: Prisma.ContaPagarWhereInput }

interface Lancamentos { receber: Set<string>; pagar: Set<string> }

async function lancamentosDoEscopo(tx: Db, empresaId: string, e: EscopoDaGravacao, antes?: Lancamentos): Promise<Lancamentos> {
  const [receber, pagar] = await Promise.all([
    e.receber ? tx.contaReceber.findMany({ where: { AND: [e.receber], empresaId }, select: { id: true, lancamentoId: true } }) : [],
    e.pagar ? tx.contaPagar.findMany({ where: { AND: [e.pagar], empresaId }, select: { id: true, lancamentoId: true } }) : [],
  ]);
  const raiz = (c: { id: string; lancamentoId: string | null }) => c.lancamentoId ?? c.id;
  return { receber: new Set([...(antes?.receber ?? []), ...receber.map(raiz)]), pagar: new Set([...(antes?.pagar ?? []), ...pagar.map(raiz)]) };
}

async function fotografar(tx: Db, empresaId: string, l: Lancamentos): Promise<Foto> {
  const foto: Foto = new Map();
  await fotoDoReceber(tx, empresaId, [...l.receber], foto);
  await fotoDoPagar(tx, empresaId, [...l.pagar], foto);
  return foto;
}

/**
 * A conta sem data de competência conta pelo vencimento. Mudou o vencimento e o mês dela está fechado: o mês fechado não
 * muda, a competência original fica gravada (como na renegociação) e o vencimento novo vale.
 */
async function manterCompetencia(tx: Tx, empresaId: string, antes: Foto, depois: Foto, fechados: ReadonlySet<string>) {
  for (const [chave, a] of antes) {
    const d = depois.get(chave);
    if (!a.dia || !d?.dia || d.mes === a.mes || !fechados.has(a.mes)) continue;
    const [lista, id] = [chave.slice(0, 1), chave.slice(2)];
    const data = { dataCompetencia: diaCivilDeChave(a.dia) };
    const evento = { empresaId, tipo: "EDITADA", detalhe: msgCompetenciaMantida(a.dia), usuarioId: null };
    if (lista === "r") {
      await tx.contaReceber.updateMany({ where: { OR: [{ id }, { lancamentoId: id }], empresaId, dataCompetencia: null }, data });
      await tx.contaReceberEvento.create({ data: { ...evento, contaReceberId: id } });
    } else {
      await tx.contaPagar.updateMany({ where: { OR: [{ id }, { lancamentoId: id }], empresaId, dataCompetencia: null }, data });
      await tx.contaPagarEvento.create({ data: { ...evento, contaPagarId: id } });
    }
    depois.set(chave, { mes: a.mes, valor: d.valor });
  }
}

/**
 * Antes de o banco mudar o vencimento do boleto (o código do boleto grava a data sozinho): a conta sem competência
 * própria, de um mês fechado, fica com a competência gravada. Não muda número nenhum.
 */
export async function fixarCompetenciaFechada(empresaId: string, contaId: string): Promise<void> {
  const c = await prisma.contaReceber.findFirst({ where: { id: contaId, empresaId, lancamentoId: null, dataCompetencia: null }, select: { dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true } });
  if (!c) return;
  const dia = diaDaReceita(c);
  if (!(await mesesFechados(empresaId)).has(dia.slice(0, 7))) return;
  await prisma.contaReceber.updateMany({ where: { id: contaId, empresaId, dataCompetencia: null }, data: { dataCompetencia: diaCivilDeChave(dia) } });
}

let pontos = 0;

/**
 * Roda a gravação `fn` e recusa (ErroMesFechado) se ela mudou, criou ou tirou algo de um mês fechado. Dentro da
 * transação da gravação: a recusa desfaz tudo. Sem mês fechado, só uma leitura a mais.
 */
export async function comMesAberto<T>(tx: Tx, empresaId: string, escopo: EscopoDaGravacao, fn: () => Promise<T>): Promise<T> {
  const fechados = await fechadosParaGravar(tx, empresaId);
  if (!fechados.size) return fn();
  const contas = await lancamentosDoEscopo(tx, empresaId, escopo);
  const antes = await fotografar(tx, empresaId, contas);
  // A recusa desfaz só esta gravação: o lote segue com as outras contas
  const ponto = `mes_fechado_${++pontos}`;
  await tx.$executeRawUnsafe(`SAVEPOINT ${ponto}`);
  try {
    const r = await fn();
    const depois = await fotografar(tx, empresaId, await lancamentosDoEscopo(tx, empresaId, escopo, contas));
    for (const [chave, d] of depois) if (d.livre && !antes.has(chave)) depois.delete(chave);
    await manterCompetencia(tx, empresaId, antes, depois, fechados);
    const meses = mesesMexidos(antes as FotoDaCompetencia, depois as FotoDaCompetencia, fechados);
    if (meses.length) throw new ErroMesFechado(meses);
    return r;
  } catch (e) {
    if (e instanceof ErroMesFechado) await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${ponto}`);
    throw e;
  }
}

/** A recusa do mês fechado no erro que a tela de cada módulo já mostra, com a mesma mensagem */
export async function recusaComo<T>(erro: (mensagem: string) => Error, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw e instanceof ErroMesFechado ? erro(e.message) : e;
  }
}

/** Os meses fechados das contas pedidas (a tela avisa antes): id da conta → "AAAA-MM" */
export async function mesFechadoDasContas(empresaId: string, lista: "receber" | "pagar", ids: readonly string[], db: Db = prisma): Promise<Map<string, string>> {
  const fechados = await mesesFechados(empresaId, db);
  const saida = new Map<string, string>();
  if (!fechados.size || !ids.length) return saida;
  if (lista === "receber") {
    const contas = await db.contaReceber.findMany({ where: { id: { in: [...ids] }, empresaId }, select: { id: true, lancamentoId: true } });
    for (const [id, dias] of await diasDaCompetencia(db, empresaId, contas)) {
      const mes = dias.map((d) => d.slice(0, 7)).find((m) => fechados.has(m));
      if (mes) saida.set(id, mes);
    }
    return saida;
  }
  const DATAS = { dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true } as const;
  const contas = await db.contaPagar.findMany({ where: { id: { in: [...ids] }, empresaId }, select: { id: true, ...DATAS, lancamento: { select: DATAS } } });
  for (const c of contas) {
    const mes = diaDaDespesa(c.lancamento ?? c).slice(0, 7);
    if (fechados.has(mes)) saida.set(c.id, mes);
  }
  return saida;
}
