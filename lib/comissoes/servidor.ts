/**
 * COM-1 — COMISSÕES no servidor: gerar (na aprovação do orçamento), sincronizar (liberar/estornar pelo que
 * aconteceu de fato), o que entra no fechamento do mês e o extrato da própria pessoa. Tudo por empresa.
 *
 * A liberação NÃO é empurrada pelo código do financeiro: ela é RECALCULADA a partir do estado real (recebimentos
 * não estornados das faturas vivas, status do orçamento e da OS) sempre que alguém olha — o fechamento do mês e
 * o extrato. Recalcular é idempotente: cria só a diferença (liberação ou estorno), e o fechamento trava a empresa.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { equipamentoNoExtrato, type PapeisDaPessoa } from "./frase";
import { emLotesDeIds } from "@/lib/lotes-ids";
import { medicoesDasOrigens, type OrigemDaFatura } from "@/lib/faturamento-os";
import { aplicarTetos, inicioDoMesSeguinte, type Excedente, type TetoComissao } from "./executor";
import { retornoDiasDaEmpresa } from "@/lib/desempenho/retorno-dias-server";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { ultimosCustosOuMedios } from "@/lib/estoque/custo";
import { valorDesconto } from "@/lib/orcamentos/calculo";
import {
  VENDA_VIVA, alvoLiberado, liberacaoPorMes, baseDaFracao, vendaTodaFaturada, ateOFimDaCompetencia, dentroDaCompetencia, inicioDaCompetenciaBR, fimDaCompetenciaBR, chaveDaRegra, dataDeEmissao, lerVencimento, faturaFoiCancelada, fracoesEmitidas, fracoesDoPeriodo, valorNoPeriodo, type FracoesDoPeriodo, ultimaEmissaoNoPeriodo, vendaComFaturaCancelada, type FaturaDaVenda, comissoesDaVenda, entradasDaFatura, inicioDaCompetencia, vistaPadrao, comissoesPorPessoa, descricaoDaRegra, fimDaCompetencia, fracaoRecebida, itensDaVenda, noPeriodo,
  movimentoNecessario, round2, situacaoDaComissao, chaveDaPessoa, type QuandoExecutor, type EntradaDaVenda, type FaturaRecebida, type Quando, type Vista, type RegraComissao, type normalizarRegra, ROTULO_DIVISAO, ROTULO_PAPEL, type Divisao, type Papel,
} from "./regras";
import { semPagarPorGarantia } from "./garantia-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";

type Db = Prisma.TransactionClient | typeof prisma;
type Tx = Prisma.TransactionClient;

/**
 * COM-1.1 — a comissão do vendedor que SAIU numa troca de vendedor depois da liberação: fica no histórico (o que
 * foi liberado e o estorno da troca), mas não vale mais nada (alvo 0), não conta como "já gerada" e sai do relatório.
 */
export const PAPEL_SUBSTITUIDO = "VENDEDOR_ANTERIOR";
/**
 * PJ4.2b (decisão 2) — a comissão de um orçamento CANCELADO e REATIVADO (voltou para rascunho): fica no histórico
 * como "substituída". Não tem mais nada previsto, não conta como "já gerada" (a nova aprovação gera com o valor e as
 * regras do dia) e não libera nem estorna nada sozinha. O que ela já tinha liberado (o dinheiro que entrou antes do
 * cancelamento) PASSA para a comissão nova da mesma pessoa, conforme a nova vai sendo devida: nada já liberado ou pago
 * é estornado da pessoa, e a mesma entrada de dinheiro não paga duas vezes.
 */
export const PAPEL_REATIVADA = "SUBSTITUIDA_REATIVACAO";
/** Os papéis "substituída" (no histórico, fora dos totais e do relatório) */
export const PAPEIS_SUBSTITUIDOS = [PAPEL_SUBSTITUIDO, PAPEL_REATIVADA] as const;
export const ehSubstituida = (papel: string) => (PAPEIS_SUBSTITUIDOS as readonly string[]).includes(papel);
const valendo = { papel: { notIn: [...PAPEIS_SUBSTITUIDOS] } };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** A empresa usa comissão? (alguma regra ativa ou alguma comissão já gerada) — sem isso, nada de comissão aparece. */
export async function empresaUsaComissao(empresaId: string, db: Db = prisma): Promise<boolean> {
  const [regras, comissoes] = await Promise.all([
    db.comissaoRegra.count({ where: { empresaId, ativo: true } }),
    db.comissao.count({ where: { empresaId } }),
  ]);
  return regras > 0 || comissoes > 0;
}

/** O colaborador ligado ao usuário (mesmo e-mail, ativo) — dá o cargo (regras por cargo) e junta bônus + comissão na folha. */
export async function colaboradorDoUsuario(empresaId: string, usuarioId: string, db: Db = prisma) {
  const u = await db.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { id: true, nome: true, email: true } });
  if (!u) return null;
  const t = await db.tecnico.findFirst({
    where: { empresaId, ativo: true, email: { equals: u.email.trim(), mode: "insensitive" } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, cargoId: true },
  });
  return { usuarioId: u.id, nome: u.nome, tecnicoId: t?.id ?? null, cargoId: t?.cargoId ?? null };
}

/** Os papéis (Vendedor, Executor) com regra ATIVA que vale para a pessoa: dela, do cargo dela ou de todos */
export async function papeisDoUsuario(empresaId: string, usuarioId: string, db: Db = prisma): Promise<PapeisDaPessoa> {
  const [regras, colaborador] = await Promise.all([
    db.comissaoRegra.findMany({ where: { empresaId, ativo: true, papel: { in: ["VENDEDOR", "EXECUTOR"] } }, select: { papel: true, quemTipo: true, usuarioId: true, cargoId: true } }),
    colaboradorDoUsuario(empresaId, usuarioId, db),
  ]);
  const vale = (r: { quemTipo: string; usuarioId: string | null; cargoId: string | null }) =>
    r.quemTipo === "PESSOA" ? r.usuarioId === usuarioId : r.quemTipo === "CARGO" ? !!colaborador?.cargoId && r.cargoId === colaborador.cargoId : true;
  const minhas = regras.filter(vale);
  return { vendedor: minhas.some((r) => r.papel === "VENDEDOR"), executor: minhas.some((r) => r.papel === "EXECUTOR") };
}

/** As regras ativas da empresa, no formato das regras puras */
export async function regrasAtivas(empresaId: string, db: Db = prisma): Promise<RegraComissao[]> {
  const rs = await db.comissaoRegra.findMany({ where: { empresaId, ativo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
  return rs.map((r) => ({
    id: r.id, quemTipo: r.quemTipo as RegraComissao["quemTipo"], usuarioId: r.usuarioId, cargoId: r.cargoId, papel: r.papel as RegraComissao["papel"],
    sobreTipo: r.sobreTipo as RegraComissao["sobreTipo"], categoria: r.categoria, servicoId: r.servicoId, base: r.base as RegraComissao["base"], valor: num(r.valor), ativo: r.ativo,
    divisao: r.divisao as RegraComissao["divisao"], divisaoCargos: lerDivisaoCargos(r.divisaoCargos),
    tipoContrato: r.tipoContrato as RegraComissao["tipoContrato"], meses: r.meses,
  }));
}

/** O { cargoId: % } gravado (o que não for número positivo fica de fora) */
export function lerDivisaoCargos(v: unknown): Record<string, number> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const lidos = Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, Number(x)] as const).filter(([, x]) => Number.isFinite(x) && x > 0);
  return lidos.length ? Object.fromEntries(lidos) : null;
}

const travarEmpresa = (tx: Prisma.TransactionClient, empresaId: string) => tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${`comissoes:${empresaId}`}))`;

/**
 * GERA as comissões de um orçamento recém-aprovado: uma por item que tenha regra, para o vendedor, CONGELADAS
 * (regra, base, taxa, valor e o "quando" da empresa hoje). Idempotente: orçamento que já tem comissão não gera
 * de novo. Só orçamento comum (proposta de contrato fica fora nesta leva), aprovado e com vendedor.
 */
export async function gerarComissoesDoOrcamento(
  empresaId: string, orcamentoId: string, agora: Date = new Date(),
  /** COM-1.1 (troca de vendedor): grava na transação da troca, com o "quando"/impostos congelados da comissão antiga */
  na?: { tx: Tx; quando?: Quando; liquidaImpostos?: boolean },
): Promise<number> {
  const db: Db = na?.tx ?? prisma;
  const regras = await regrasAtivas(empresaId, db);
  if (!regras.length) return 0;
  const o = await db.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: {
      status: true, tipo: true, vendedorId: true, issAliquota: true,
      descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true,
      servicos: { select: { id: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { categoria: true } }, materiais: { select: { custoUnit: true, quantidade: true, comportamento: true } } } },
      produtos: { select: { id: true, produtoId: true, descricao: true, quantidade: true, valorTotal: true, material: { select: { custoUnit: true } } } },
    },
  });
  if (!o || o.tipo !== "COMUM" || !o.vendedorId || !(VENDA_VIVA as readonly string[]).includes(o.status)) return 0;
  const pessoa = await colaboradorDoUsuario(empresaId, o.vendedorId, db);
  if (!pessoa) return 0;
  const cfg = await db.configuracao.findUnique({ where: { empresaId }, select: { comissaoQuando: true, comissaoLiquidaImpostos: true } });
  const quando = na?.quando ?? ((cfg?.comissaoQuando ?? "RECEBIMENTO") as Quando);
  const liquida = na?.liquidaImpostos ?? cfg?.comissaoLiquidaImpostos ?? false;

  // O custo de cada item (só servidor): serviço = materiais inclusos; peça = custo do material de origem ou último custo de compra (sem compra, o custo médio)
  const avulsos = o.produtos.filter((p) => !p.material && p.produtoId).map((p) => p.produtoId!);
  const custos = avulsos.length ? await ultimosCustosOuMedios(empresaId, avulsos) : new Map<string, number>();
  const subS = o.servicos.reduce((s, l) => s + num(l.valorTotal), 0);
  const subP = o.produtos.reduce((s, l) => s + num(l.valorTotal), 0);
  const itens = itensDaVenda({
    issAliquota: o.issAliquota,
    descontoServicos: valorDesconto(subS, o.descontoServicos, o.tipoDescontoServicos),
    descontoProdutos: valorDesconto(subP, o.descontoProdutos, o.tipoDescontoProdutos),
    servicos: o.servicos.map((l) => {
      const inclusos = l.materiais.filter((m) => m.comportamento === "INCLUSO_NO_SERVICO");
      const custo = inclusos.some((m) => m.custoUnit == null) ? null : round2(inclusos.reduce((s, m) => s + num(m.custoUnit) * num(m.quantidade), 0));
      return { id: l.id, servicoId: l.servicoId, categoria: l.servico?.categoria ?? null, descricao: l.descricao, quantidade: l.quantidade, valorTotal: l.valorTotal, custo };
    }),
    produtos: o.produtos.map((l) => {
      const unit = l.material ? (l.material.custoUnit == null ? null : num(l.material.custoUnit)) : l.produtoId ? custos.get(l.produtoId) ?? null : null;
      return { id: l.id, servicoId: null, categoria: null, descricao: l.descricao, quantidade: l.quantidade, valorTotal: l.valorTotal, custo: unit == null ? null : round2(unit * num(l.quantidade)) };
    }),
  });
  const calculadas = comissoesDaVenda(itens, regras, { usuarioId: pessoa.usuarioId, cargoId: pessoa.cargoId }, liquida);
  if (!calculadas.length) return 0;

  // Os nomes da regra como eram (a descrição fica congelada na comissão)
  const [usuarios, cargos, servicos] = await Promise.all([
    db.usuario.findMany({ where: { empresaId, id: { in: calculadas.map((c) => c.regra.usuarioId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
    db.cargo.findMany({ where: { empresaId, id: { in: calculadas.map((c) => c.regra.cargoId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
    db.servico.findMany({ where: { empresaId, id: { in: calculadas.map((c) => c.regra.servicoId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
  ]);
  const nome = (lista: { id: string; nome: string }[], id?: string | null) => lista.find((x) => x.id === id)?.nome ?? null;

  const gravar = async (tx: Tx) => {
    await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${`comissao-orc:${orcamentoId}`}))`;
    // Idempotente: já há comissão valendo (a do vendedor substituído numa troca não conta)
    if (await tx.comissao.count({ where: { orcamentoId, ...valendo } })) return 0;
    await tx.comissao.createMany({
      data: calculadas.map((c) => ({
        empresaId, orcamentoId, usuarioId: pessoa.usuarioId, beneficiarioNome: pessoa.nome, papel: c.regra.papel,
        itemTipo: c.item.tipo, itemId: c.item.id, descricao: c.item.descricao, quantidade: c.item.quantidade,
        regraId: c.regra.id, regraDescricao: descricaoDaRegra(c.regra, { pessoa: nome(usuarios, c.regra.usuarioId), cargo: nome(cargos, c.regra.cargoId), servico: nome(servicos, c.regra.servicoId) }),
        base: c.regra.base, baseValor: c.baseValor, taxa: c.taxa, valor: c.valor, quando, liquidaImpostos: liquida, criadoEm: agora,
      })),
    });
    return calculadas.length;
  };
  if (na) {
    const n = await gravar(na.tx);
    if (n) await sincronizarNaTransacao(na.tx, empresaId, { orcamentoIds: [orcamentoId] }, agora);
    return n;
  }
  const criadas = await prisma.$transaction(gravar);
  if (criadas) await sincronizarComissoes(empresaId, { orcamentoIds: [orcamentoId] }, agora);
  return criadas;
}

/* ───────── quanto da venda já entrou ───────── */

/**
 * O recebido de cada fatura viva do orçamento (e da OS gerada dele), na proporção do que é desta venda: as contas
 * a receber da fatura (e as parcelas dela), os recebimentos não estornados e, na conta renegociada, a parte dela
 * no que já entrou da renegociação. Conta RECEBIDA antiga (sem recebimentos registrados) vale o valor dela.
 */
export interface RecebimentoDaVenda {
  faturas: FaturaRecebida[];
  ultimaData: Date | null;
  /** PJ4.2b (decisão 1): a venda está toda faturada e o quanto as faturas vivas cobram desta venda (a base da fração) */
  todaFaturada?: boolean;
  faturado?: number;
  /** Cada entrada de dinheiro, em reais DESTA venda (o recebido × a parte dela na fatura), com a data: o relatório "por data de recebimento" */
  entradas: EntradaDaVenda[];
}

/**
 * O recebido de cada origem — o orçamento (o vendedor) ou a OS (o técnico, COM-2): as faturas dela e, nelas, a parte
 * que é desta venda/OS (as linhas que apontam para o orçamento ou para a OS gerada dele).
 */
export async function recebimentoDaOrigem(db: Db, empresaId: string, origem: OrigemDaFatura): Promise<RecebimentoDaVenda> {
  return (await recebimentosDasOrigens(db, empresaId, [origem]))[0];
}

/** O mesmo, para muitas vendas de uma vez (na ordem recebida): com cinco anos de vendas, uma por uma levava 25 s */
export async function recebimentosDasOrigens(db: Db, empresaId: string, origens: readonly OrigemDaFatura[]): Promise<RecebimentoDaVenda[]> {
  const medsDe = await medicoesDasOrigens(db, origens);
  const comFatura = origens.filter((_, i) => medsDe[i].length);
  const ids = [...new Set(medsDe.flatMap((l) => l.map((m) => m.id)))];
  const [porOs, porOrcamento, itens, { porMed, brutas, ultimaPorMed }] = await Promise.all([
    emLotesDeIds(comFatura.flatMap((o) => o.osId ?? []), (lote) => db.ordemServico.findMany({ where: { id: { in: lote }, empresaId }, select: { id: true, orcamentoOrigemId: true } })),
    emLotesDeIds(comFatura.flatMap((o) => (o.osId ? [] : o.orcamentoId ?? [])), (lote) => db.ordemServico.findMany({ where: { orcamentoOrigemId: { in: lote }, empresaId }, select: { id: true, orcamentoOrigemId: true } })),
    emLotesDeIds(ids, (lote) => db.medicaoItem.findMany({ where: { medicao: { empresaId }, medicaoId: { in: lote } }, select: { medicaoId: true, valorTotal: true, orcamentoId: true, ordemServicoId: true } })),
    recebidoDasMedicoes(db, empresaId, ids),
  ]);
  const osPorId = new Map(porOs.map((o) => [o.id, o])), osPorOrcamento = new Map(porOrcamento.map((o) => [o.orcamentoOrigemId, o]));
  const itensDe = agrupar(itens, (i) => i.medicaoId);
  return origens.map((origem, n) => {
    const meds = medsDe[n];
    if (!meds.length) return { faturas: [], ultimaData: null, entradas: [], todaFaturada: false, faturado: 0 };
    const os = origem.osId ? osPorId.get(origem.osId) : osPorOrcamento.get(origem.orcamentoId!);
    const orcamentoId = origem.orcamentoId ?? os?.orcamentoOrigemId ?? null;
    const entradas: EntradaDaVenda[] = [];
    let ultimaData: Date | null = null;
    const faturas: FaturaRecebida[] = meds.map((m) => {
      const doMed = itensDe.get(m.id) ?? [];
      const total = doMed.reduce((s, i) => s + num(i.valorTotal), 0);
      const daVenda = doMed.filter((i) => (!!orcamentoId && i.orcamentoId === orcamentoId) || (!!os && i.ordemServicoId === os.id)).reduce((s, i) => s + num(i.valorTotal), 0);
      // Fatura avulsa (desta venda) ou sem linha que aponte para a venda (achada pelo relatório da OS): é toda desta venda
      const parte = m.avulsa || total <= 0 || daVenda <= 0 ? 1 : Math.min(1, daVenda / total);
      const r = porMed.get(m.id) ?? { aCobrar: 0, recebido: 0 };
      const f = { daVenda: round2(num(m.valorLiquido) * parte), aCobrar: round2(r.aCobrar), recebido: round2(r.recebido) };
      entradas.push(...entradasDaFatura(f, brutas.get(m.id) ?? []));
      const ultima = ultimaPorMed.get(m.id);
      if (ultima && (!ultimaData || ultima > ultimaData)) ultimaData = ultima;
      return f;
    });
    return { faturas, ultimaData, entradas, todaFaturada: vendaTodaFaturada(meds), faturado: round2(faturas.reduce((s, f) => s + f.daVenda, 0)) };
  });
}

function agrupar<T, K>(itens: readonly T[], chave: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of itens) { const k = chave(x), l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return m;
}

/** PJ4.2b (decisão 1): a base da fração recebida desta venda/OS (o total faturado, com a venda toda faturada) */
export const baseRecebida = (totalVenda: number, rec: Pick<RecebimentoDaVenda, "todaFaturada" | "faturado">) =>
  baseDaFracao(totalVenda, { todaFaturada: !!rec.todaFaturada, faturado: rec.faturado ?? 0 });

/**
 * O que cada fatura (medição) cobra e o que já entrou dela: as contas a receber (e as parcelas), os recebimentos
 * não estornados e, na conta renegociada, a parte dela no que já entrou da renegociação. Conta RECEBIDA antiga (sem
 * recebimentos registrados) vale o valor dela. `brutas`: cada entrada de dinheiro da fatura, com a data.
 * (Compartilhado pela venda — COM-1 — e pela mensalidade do contrato — COM-1.2.)
 */
export async function recebidoDasMedicoes(db: Db, empresaId: string, ids: string[]) {
  const porMed = new Map<string, { aCobrar: number; recebido: number }>();
  /** As entradas cruas de cada fatura (valor recebido nela, com a data), antes de virar a parte desta venda */
  const brutas = new Map<string, { data: Date; valor: number }[]>();
  /** A data da última entrada de cada fatura */
  const ultimaPorMed = new Map<string, Date>();
  if (!ids.length) return { porMed, brutas, ultimaPorMed };
  const contas = await contasDasMedicoes(ids, (where) => db.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, ...where },
    select: {
      id: true, medicaoId: true, valor: true, status: true, dataRecebimento: true, lancamento: { select: { medicaoId: true } },
      recebimentos: { where: { estornadoEm: null }, select: { valor: true, data: true } },
    },
  }));
  // Renegociação: o que entrou na conta nova, repartido pelo saldo de cada conta renegociada (a mesma regra das outras telas)
  const renegociado = await recebidoPelaRenegociacao(db, empresaId, contas);

  const marcar = (med: string, d: Date | null | undefined) => { const ja = ultimaPorMed.get(med); if (d && (!ja || d > ja)) ultimaPorMed.set(med, d); };
  const entrar = (med: string, data: Date | null | undefined, valor: number) => {
    if (!data || valor <= 0) return;
    const l = brutas.get(med);
    if (l) l.push({ data, valor }); else brutas.set(med, [{ data, valor }]);
  };
  for (const c of contas) {
    const med = c.medicaoId ?? c.lancamento?.medicaoId;
    if (!med) continue;
    const a = porMed.get(med) ?? { aCobrar: 0, recebido: 0 };
    a.aCobrar += num(c.valor);
    let recebido = c.recebimentos.reduce((s, r) => s + num(r.valor), 0);
    c.recebimentos.forEach((r) => { marcar(med, r.data); entrar(med, r.data, num(r.valor)); });
    if (c.status === "RECEBIDO" && !c.recebimentos.length) { recebido = num(c.valor); marcar(med, c.dataRecebimento); entrar(med, c.dataRecebimento, num(c.valor)); }
    // Cada entrada da conta nova vale para esta na proporção do saldo dela
    for (const e of renegociado.get(c.id)?.entradas ?? []) { recebido += e.valor; marcar(med, e.data); entrar(med, e.data, e.valor); }
    a.recebido += recebido;
    porMed.set(med, a);
  }
  return { porMed, brutas, ultimaPorMed };
}

/**
 * As contas das faturas, por um caminho de cada vez: a ligada à fatura e a parcela, ligada pelo lançamento. Juntos num
 * OU, o banco lia a tabela de contas inteira.
 */
async function contasDasMedicoes<T extends { id: string }>(ids: string[], ler: (where: Prisma.ContaReceberWhereInput) => Promise<T[]>): Promise<T[]> {
  const [diretas, parcelas] = await Promise.all([
    emLotesDeIds(ids, (lote) => ler({ medicaoId: { in: lote } })),
    emLotesDeIds(ids, (lote) => ler({ lancamento: { medicaoId: { in: lote } } })),
  ]);
  return [...new Map([...diretas, ...parcelas].map((c) => [c.id, c])).values()];
}

/* ───────── as faturas da venda, vivas e canceladas (COM-1.1) ───────── */

/**
 * TODAS as faturas (medições) ligadas à venda — vivas e canceladas, pelos mesmos caminhos de `medicoesDaOrigem`
 * (item do orçamento, item da OS gerada, relatório MEDICAO_COMPLETA), pelo id do orçamento — com: cancelada (a medição ou todos os
 * títulos), a data de emissão (NFS-e autorizada > NF registrada > enviada > 1º título) e o quanto é desta venda.
 */
export async function faturasDasVendas(db: Db, empresaId: string, orcamentoIds: readonly string[]): Promise<Map<string, FaturaDaVenda[]>> {
  const geradas = await emLotesDeIds(orcamentoIds, (lote) => db.ordemServico.findMany({ where: { orcamentoOrigemId: { in: lote }, empresaId }, select: { id: true, orcamentoOrigemId: true } }));
  const osDe = new Map(geradas.map((o) => [o.orcamentoOrigemId!, o.id]));
  const osIds = geradas.map((o) => o.id);
  const [porOrc, porOs, porRel] = await Promise.all([
    emLotesDeIds(orcamentoIds, (lote) => db.medicaoItem.findMany({ where: { medicao: { empresaId }, orcamentoId: { in: lote } }, select: { medicaoId: true, orcamentoId: true } })),
    emLotesDeIds(osIds, (lote) => db.medicaoItem.findMany({ where: { medicao: { empresaId }, ordemServicoId: { in: lote } }, select: { medicaoId: true, ordemServicoId: true } })),
    emLotesDeIds(osIds, (lote) => db.relatorioOs.findMany({ where: { empresaId, ordemServicoId: { in: lote }, escopo: "MEDICAO_COMPLETA", medicaoId: { not: null } }, select: { medicaoId: true, ordemServicoId: true } })),
  ]);
  const doOrc = agrupar(porOrc, (x) => x.orcamentoId), daOs = agrupar([...porOs, ...porRel], (x) => x.ordemServicoId);
  const ids = [...new Set([...porOrc, ...porOs, ...porRel].flatMap((x) => x.medicaoId ?? []))];
  const [meds, titulos] = await Promise.all([
    emLotesDeIds(ids, (lote) => db.medicao.findMany({
      where: { id: { in: lote }, empresaId },
      select: {
        id: true, status: true, avulsa: true, faturaParcial: true, percentualFaturado: true, valorLiquido: true, dataEnvio: true,
        itens: { select: { valorTotal: true, orcamentoId: true, ordemServicoId: true } },
        nfs: { select: { emitidaEm: true } },
        notasFiscais: { where: { status: "CONCLUIDO" }, select: { autorizadaEm: true } },
      },
    })),
    contasDasMedicoes(ids, (where) => db.contaReceber.findMany({
      where: { empresaId, status: { not: "PARCELADO" }, ...where },
      select: { id: true, medicaoId: true, status: true, excluidaEm: true, criadoEm: true, lancamento: { select: { medicaoId: true } } },
    })),
  ]);
  const posicao = new Map(meds.map((m, i) => [m.id, i]));
  const titulosDe = agrupar(titulos, (t) => t.medicaoId ?? t.lancamento?.medicaoId);
  return new Map(orcamentoIds.map((orcamentoId) => {
    const osId = osDe.get(orcamentoId);
    const minhas = [...new Set([...(doOrc.get(orcamentoId) ?? []), ...(osId ? daOs.get(osId) ?? [] : [])].flatMap((x) => posicao.get(x.medicaoId!) ?? []))].sort((a, b) => a - b);
    return [orcamentoId, minhas.map((i) => meds[i]).map((m) => {
      const dela = titulosDe.get(m.id) ?? [];
      const total = m.itens.reduce((s, i) => s + num(i.valorTotal), 0);
      const daVenda = m.itens.filter((i) => i.orcamentoId === orcamentoId || (!!osId && i.ordemServicoId === osId)).reduce((s, i) => s + num(i.valorTotal), 0);
      const parte = m.avulsa || total <= 0 || daVenda <= 0 ? 1 : Math.min(1, daVenda / total);
      const vivos = dela.filter((t) => t.status !== "CANCELADO" && !t.excluidaEm);
      return {
        cancelada: faturaFoiCancelada(m.status, dela.map((t) => ({ cancelado: t.status === "CANCELADO" || !!t.excluidaEm }))),
        emitidaEm: m.status === "RASCUNHO" ? null : dataDeEmissao({
          nfseAutorizadas: m.notasFiscais.map((n) => n.autorizadaEm), nfsRegistradas: m.nfs.map((n) => n.emitidaEm),
          enviadaEm: m.dataEnvio, titulosEm: vivos.map((t) => t.criadoEm),
        }),
        daVenda: round2(num(m.valorLiquido) * parte),
        avulsa: m.avulsa, faturaParcial: m.faturaParcial, percentualFaturado: m.percentualFaturado,
      };
    })] as const;
  }));
}

/* ───────── sincronizar: liberar e estornar ───────── */

const MOTIVO: Record<Quando, string> = {
  RECEBIMENTO: "Recebimento da venda", APROVACAO: "Orçamento aprovado", CONCLUSAO_OS: "OS concluída",
};

/**
 * Leva cada comissão ao ALVO do gatilho congelado nela: cria a diferença como LIBERAÇÃO (+) ou ESTORNO (−).
 * A empresa fica travada durante a conta (dois recálculos ao mesmo tempo não liberam duas vezes).
 * `orcamentoIds`/`usuarioId` limitam a conta (o extrato de uma pessoa, um orçamento recém-aprovado).
 */
export async function sincronizarComissoes(empresaId: string, filtro: { orcamentoIds?: string[]; usuarioId?: string } = {}, agora: Date = new Date()): Promise<number> {
  const doVendedor = await prisma.$transaction((tx) => sincronizarNaTransacao(tx, empresaId, filtro, agora), { timeout: 60_000 });
  // COM-2: o técnico (pela OS) e COM-1.2: o contrato — ficam de fora quando a conta é só de alguns orçamentos (aprovação de uma venda)
  if (filtro.orcamentoIds) return doVendedor;
  const { sincronizarExecutor } = await import("./executor-server");
  const { sincronizarContratos } = await import("./contrato-server");
  return doVendedor + (await sincronizarExecutor(empresaId, { usuarioId: filtro.usuarioId }, agora)).lancamentos
    + (await sincronizarContratos(empresaId, { usuarioId: filtro.usuarioId }, agora));
}

/** O recálculo das comissões do VENDEDOR, dentro de uma transação que já existe (a troca de vendedor) */
async function sincronizarNaTransacao(tx: Tx, empresaId: string, filtro: { orcamentoIds?: string[]; usuarioId?: string }, agora: Date): Promise<number> {
  {
    await travarEmpresa(tx, empresaId);
    const comissoes = await tx.comissao.findMany({
      // Só as do VENDEDOR (vêm de um orçamento); as do técnico (vêm da OS) têm a conta própria (lib/comissoes/executor-server)
      where: { empresaId, orcamentoId: filtro.orcamentoIds ? { in: filtro.orcamentoIds } : { not: null }, ...(filtro.usuarioId ? { usuarioId: filtro.usuarioId } : {}) },
      select: { id: true, orcamentoId: true, usuarioId: true, valor: true, quando: true, papel: true, criadoEm: true, lancamentos: { select: { valor: true } } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
    if (!comissoes.length) return 0;
    const orcIds = [...new Set(comissoes.map((c) => c.orcamentoId!))];
    const orcs = await tx.orcamento.findMany({
      where: { id: { in: orcIds }, empresaId },
      select: { id: true, status: true, totalGeral: true, osGerada: { select: { status: true, dataConclusao: true } } },
    });
    const novos: Prisma.ComissaoLancamentoCreateManyInput[] = [];
    const porOrcamento = agrupar(comissoes, (c) => c.orcamentoId!);
    const peloRecebido = orcs.filter((o) => porOrcamento.get(o.id)!.some((c) => c.quando === "RECEBIMENTO")).map((o) => o.id);
    // COM-1.1: na aprovação e na conclusão, a fatura cancelada (sem outra viva) estorna
    const pelasFaturas = orcs.filter((o) => porOrcamento.get(o.id)!.some((c) => c.quando !== "RECEBIMENTO")).map((o) => o.id);
    const recebidos = await recebimentosDasOrigens(tx, empresaId, peloRecebido.map((orcamentoId) => ({ orcamentoId })));
    const recebidoDe = new Map(peloRecebido.map((id, i) => [id, recebidos[i]]));
    const faturasDe = await faturasDasVendas(tx, empresaId, pelasFaturas);
    for (const o of orcs) {
      const desta = porOrcamento.get(o.id)!;
      const rec = recebidoDe.get(o.id) ?? { faturas: [], ultimaData: null, entradas: [] };
      const faturas = faturasDe.get(o.id);
      // PJ4.2b (decisão 1): com a venda toda faturada, a fração é sobre o total faturado (receber tudo libera 100%)
      const base = baseRecebida(num(o.totalGeral), rec);
      const estado = {
        statusOrcamento: o.status,
        osConcluida: o.osGerada?.status === "CONCLUIDA",
        fracao: fracaoRecebida(rec.faturas, base),
        faturaCancelada: !!faturas && vendaComFaturaCancelada(faturas),
      };
      // PJ4.2b (decisão 2): o já liberado nas comissões da venda reativada passa para as novas da mesma pessoa
      const jaDe = new Map(desta.map((c) => [c.id, round2(c.lancamentos.reduce((s, l) => s + num(l.valor), 0))]));
      novos.push(...repassarDaReativacao(empresaId, desta, jaDe, (c) => alvoLiberado({ valor: num(c.valor), quando: c.quando as Quando }, estado), agora));
      for (const c of desta) {
        const quando = c.quando as Quando;
        // A da venda reativada não libera nem estorna mais nada sozinha (o que ela tinha passa às novas, acima)
        if (c.papel === PAPEL_REATIVADA) continue;
        const substituida = c.papel === PAPEL_SUBSTITUIDO;
        const alvo = substituida ? 0 : alvoLiberado({ valor: num(c.valor), quando }, estado);
        const ja = jaDe.get(c.id)!;
        const mov = movimentoNecessario(alvo, ja);
        if (!mov) continue;
        const motivo = substituida ? MOTIVO_TROCA : mov.tipo === "ESTORNO" ? motivoDoEstorno(quando, o.status, estado.faturaCancelada) : MOTIVO[quando];
        // PJ4: a liberação por recebimento vai para o mês em que cada parte do dinheiro entrou
        if (mov.tipo === "LIBERACAO" && quando === "RECEBIMENTO") {
          for (const p of liberacaoPorMes({ valorComissao: num(c.valor), totalVenda: base, jaLiberado: ja, valor: mov.valor, entradas: rec.entradas, reserva: rec.ultimaData ?? agora }))
            novos.push({ empresaId, comissaoId: c.id, usuarioId: c.usuarioId, tipo: mov.tipo, valor: p.valor, data: p.data, motivo });
          continue;
        }
        const data = mov.tipo === "ESTORNO" ? agora
          : quando === "APROVACAO" ? c.criadoEm
          : quando === "CONCLUSAO_OS" ? o.osGerada?.dataConclusao ?? agora
          : rec.ultimaData ?? agora;
        novos.push({ empresaId, comissaoId: c.id, usuarioId: c.usuarioId, tipo: mov.tipo, valor: mov.valor, data, motivo });
      }
    }
    // sem-empresa: cada linha leva o empresaId
    if (novos.length) await tx.comissaoLancamento.createMany({ data: novos });
    return novos.length;
  }
}

const MOTIVO_TROCA = "Troca de vendedor";
export const MOTIVO_REATIVADA_SAI = "Orçamento reativado: o já liberado passa para a nova aprovação";
export const MOTIVO_REATIVADA_ENTRA = "Já liberado na aprovação anterior (orçamento reativado)";

/**
 * PJ4.2b (decisão 2) — o REPASSE do que as comissões substituídas na reativação já tinham liberado para as comissões
 * novas da MESMA pessoa na mesma venda, até o quanto as novas já são devidas (o alvo de cada uma, na ordem em que
 * nasceram). Grava o par: − na antiga e + na nova, no mesmo dia (no fechamento, um anula o outro: nada é estornado
 * da pessoa). O que as novas ainda não devem fica na antiga (e passa depois, conforme o dinheiro entra). `jaDe` é
 * atualizado com o repasse (o recálculo das novas parte dele).
 */
export function repassarDaReativacao<C extends { id: string; usuarioId: string | null; papel: string }>(
  empresaId: string, comissoes: readonly C[], jaDe: Map<string, number>, alvoDe: (c: C) => number, agora: Date,
): Prisma.ComissaoLancamentoCreateManyInput[] {
  const r: Prisma.ComissaoLancamentoCreateManyInput[] = [];
  for (const usuarioId of new Set(comissoes.filter((c) => c.papel === PAPEL_REATIVADA && c.usuarioId).map((c) => c.usuarioId!))) {
    const antigas = comissoes.filter((c) => c.papel === PAPEL_REATIVADA && c.usuarioId === usuarioId && (jaDe.get(c.id) ?? 0) >= 0.01);
    const novas = comissoes.filter((c) => !ehSubstituida(c.papel) && c.usuarioId === usuarioId);
    for (const nova of novas) {
      let falta = round2(Math.max(0, alvoDe(nova) - (jaDe.get(nova.id) ?? 0)));
      for (const antiga of antigas) {
        if (falta < 0.01) break;
        const tem = jaDe.get(antiga.id) ?? 0;
        const passa = round2(Math.min(falta, tem));
        if (passa < 0.01) continue;
        r.push({ empresaId, comissaoId: antiga.id, usuarioId, tipo: "ESTORNO", valor: -passa, data: agora, motivo: MOTIVO_REATIVADA_SAI });
        r.push({ empresaId, comissaoId: nova.id, usuarioId, tipo: "LIBERACAO", valor: passa, data: agora, motivo: MOTIVO_REATIVADA_ENTRA });
        jaDe.set(antiga.id, round2(tem - passa));
        jaDe.set(nova.id, round2((jaDe.get(nova.id) ?? 0) + passa));
        falta = round2(falta - passa);
      }
    }
  }
  return r;
}

/**
 * PJ4.2b (decisão 2) — REATIVAR o orçamento cancelado (volta para rascunho): as comissões dele ficam "substituídas".
 * Antes, o recálculo leva cada uma ao que o cancelamento já pedia (na aprovação e na conclusão, o estorno de sempre;
 * no recebimento, o dinheiro que entrou continua contando) — nada além disso é estornado. A nova aprovação gera
 * comissões novas, com o valor e as regras do dia. Na mesma transação da reativação.
 */
export async function substituirComissoesNaReativacao(tx: Tx, empresaId: string, orcamentoId: string, agora: Date = new Date()): Promise<number> {
  if (!(await tx.comissao.count({ where: { empresaId, orcamentoId, ...valendo } }))) return 0;
  await sincronizarNaTransacao(tx, empresaId, { orcamentoIds: [orcamentoId] }, agora);
  return (await tx.comissao.updateMany({ where: { empresaId, orcamentoId, ...valendo }, data: { papel: PAPEL_REATIVADA } })).count;
}

export function motivoDoEstorno(quando: Quando, status: string, faturaCancelada = false): string {
  if (!(VENDA_VIVA as readonly string[]).includes(status)) return "Orçamento cancelado ou recusado depois da aprovação";
  if (faturaCancelada && quando !== "RECEBIMENTO") return "Fatura cancelada";
  if (quando === "CONCLUSAO_OS") return "A OS deixou de estar concluída";
  return "Recebimento estornado ou fatura cancelada";
}

/* ───────── o que entra no fechamento do mês ───────── */

export interface MovimentoAberto {
  id: string; usuarioId: string | null; nome: string; tecnicoId: string | null; valor: number;
  /** COM-2: a comissão do movimento (o par do teto se prende a uma delas) e o cargo da pessoa (o teto por cargo) */
  comissaoId: string; cargoId: string | null;
}

/**
 * Os movimentos ainda não pagos até o fim da competência (os de meses anteriores que ficaram para trás também
 * entram: nada se perde), com o colaborador de cada pessoa (para juntar com o bônus na mesma linha).
 */
export async function movimentosAbertos(empresaId: string, competencia: string, db: Db = prisma): Promise<MovimentoAberto[]> {
  const movs = await db.comissaoLancamento.findMany({
    // PJ4.2b (decisão 3): o fim do mês em Brasília (o dia civil 1º seguinte fica para o mês seguinte)
    where: { empresaId, fechamentoId: null, data: ateOFimDaCompetencia(competencia) },
    select: { id: true, usuarioId: true, valor: true, comissaoId: true, comissao: { select: { beneficiarioNome: true, tecnicoId: true } } },
  });
  const pessoas = new Map<string, Awaited<ReturnType<typeof colaboradorDoUsuario>>>();
  for (const uid of new Set(movs.map((m) => m.usuarioId).filter(Boolean) as string[])) pessoas.set(uid, await colaboradorDoUsuario(empresaId, uid, db));
  // QA-59: o colaborador sem login recebe pela ficha (a comissão dele guarda o colaborador)
  const semLogin = [...new Set(movs.filter((m) => !m.usuarioId && m.comissao.tecnicoId).map((m) => m.comissao.tecnicoId!))];
  const fichas = new Map((semLogin.length ? await db.tecnico.findMany({ where: { empresaId, id: { in: semLogin } }, select: { id: true, nome: true, cargoId: true } }) : []).map((t) => [t.id, t]));
  return movs.map((m) => {
    if (!m.usuarioId) {
      const t = m.comissao.tecnicoId ? fichas.get(m.comissao.tecnicoId) : undefined;
      return { id: m.id, usuarioId: null, nome: t?.nome ?? m.comissao.beneficiarioNome, tecnicoId: t?.id ?? null, valor: num(m.valor), comissaoId: m.comissaoId, cargoId: t?.cargoId ?? null };
    }
    const p = pessoas.get(m.usuarioId);
    return { id: m.id, usuarioId: m.usuarioId, nome: p?.nome ?? m.comissao.beneficiarioNome, tecnicoId: p?.tecnicoId ?? null, valor: num(m.valor), comissaoId: m.comissaoId, cargoId: p?.cargoId ?? null };
  });
}

/** O excedente do teto de uma pessoa, com a comissão a que o par −/+ se prende */
export interface ExcedenteDoMes extends Excedente { comissaoId: string }

/**
 * Por pessoa, o que entra no mês (saldo negativo fica para o mês seguinte) e os ids dos movimentos que entram.
 * COM-2: com teto, a pessoa recebe até o teto e o EXCEDENTE vai para o mês seguinte (o fechamento grava o par −/+).
 */
export function comissoesDoMes(movs: readonly MovimentoAberto[], tetos: readonly TetoComissao[] = []) {
  const todas = comissoesPorPessoa(movs);
  // QA-59: a pessoa é o login ou, sem login, o colaborador
  const quem = new Set(todas.map((p) => p.chave));
  const ids = movs.filter((m) => quem.has(chaveDaPessoa(m) ?? "")).map((m) => m.id);
  if (!tetos.length) return { pessoas: todas, ids, excedentes: [] as ExcedenteDoMes[] };
  const cargoDe = new Map(movs.filter((m) => chaveDaPessoa(m)).map((m) => [chaveDaPessoa(m)!, m.cargoId]));
  const { pessoas, excedentes } = aplicarTetos(todas, tetos, cargoDe);
  return {
    pessoas, ids,
    excedentes: excedentes.map((e) => ({ ...e, comissaoId: movs.find((m) => chaveDaPessoa(m) === e.chave && m.valor > 0)!.comissaoId })),
  };
}

/** Os tetos ativos da empresa, no formato da regra pura */
export async function tetosAtivos(empresaId: string, db: Db = prisma): Promise<TetoComissao[]> {
  const ts = await db.comissaoTeto.findMany({ where: { empresaId, ativo: true }, select: { quemTipo: true, usuarioId: true, cargoId: true, valor: true } });
  return ts.map((t) => ({ quemTipo: t.quemTipo as TetoComissao["quemTipo"], usuarioId: t.usuarioId, cargoId: t.cargoId, valor: num(t.valor) }));
}

export const MOTIVO_TETO_SAI = "Teto mensal: o excedente passa para o mês seguinte";
export const MOTIVO_TETO_ENTRA = "Excedente do teto do mês anterior";

/**
 * O par do teto, gravado AO FECHAR o mês: −excedente dentro do mês (pago junto com o fechamento: a pessoa recebe o
 * teto) e +excedente no 1º dia do mês seguinte (entra no próximo fechamento). Os dois levam a competência.
 */
export function lancamentosDoTeto(empresaId: string, competencia: string, fechamentoId: string, excedentes: readonly ExcedenteDoMes[]): Prisma.ComissaoLancamentoCreateManyInput[] {
  const ultimoInstante = new Date(fimDaCompetencia(competencia).getTime() - 1);
  return excedentes.flatMap((e) => [
    { empresaId, comissaoId: e.comissaoId, usuarioId: e.usuarioId, tipo: "ESTORNO", valor: -e.excedente, data: ultimoInstante, motivo: MOTIVO_TETO_SAI, fechamentoId, tetoCompetencia: competencia },
    { empresaId, comissaoId: e.comissaoId, usuarioId: e.usuarioId, tipo: "LIBERACAO", valor: e.excedente, data: inicioDoMesSeguinte(competencia), motivo: MOTIVO_TETO_ENTRA, fechamentoId: null, tetoCompetencia: competencia },
  ]);
}

/* ───────── o extrato da própria pessoa ───────── */

export interface VendaNoExtrato {
  /** A chave da linha: o orçamento (vendedor), "os:<id>" (técnico, COM-2) ou "ct:<id>" (contrato, COM-1.2) */
  chave: string;
  tipo: "VENDA" | "OS" | "CONTRATO";
  orcamentoId: string | null; codigo: string; nome: string; cliente: string; osNumero: string | null;
  prevista: number; liberada: number; paga: number;
  /** `emRevisao`: retorno no mesmo equipamento, aguardando o encarregado (não libera enquanto isso) */
  itens: { descricao: string; regra: string; valor: number; emRevisao?: boolean }[];
}
export interface Extrato { vendas: VendaNoExtrato[]; totais: { prevista: number; liberada: number; paga: number } }

/**
 * "Minhas comissões": o extrato da PRÓPRIA pessoa, por orçamento/OS — prevista, liberada e paga. Nunca leva custo,
 * margem nem a base em reais (a regra "% do lucro" mostra só o valor da comissão).
 */
export async function extratoDoUsuario(empresaId: string, usuarioId: string, agora: Date = new Date()): Promise<Extrato> {
  await sincronizarComissoes(empresaId, { usuarioId }, agora);
  const cs = await prisma.comissao.findMany({
    where: { empresaId, usuarioId },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: {
      id: true, usuarioId: true, tecnicoId: true, orcamentoId: true, ordemServicoId: true, contratoId: true, equipamentoId: true, descricao: true, regraDescricao: true, valor: true, papel: true,
      orcamento: { select: { codigo: true, nome: true, status: true, cliente: { select: { nome: true } }, osGerada: { select: { numero: true } } } },
      contrato: { select: { numero: true, tipo: true, status: true, cliente: { select: { nome: true } } } },
      ordemServico: { select: { numero: true, chamadoNumero: true, status: true, cliente: { select: { nome: true } } } },
      lancamentos: { select: { valor: true, fechamento: { select: { situacao: true } } } },
      revisoes: { where: { situacao: "A_REVISAR" }, select: { id: true } },
    },
    take: LIMITE_EXTRATO,
  });
  // PJ4: os TOTAIS contam todas as comissões (a lista mostra as mais recentes); com mais que o limite, uma conta só dos números
  const todas = cs.length < LIMITE_EXTRATO ? cs : await prisma.comissao.findMany({
    where: { empresaId, usuarioId },
    select: {
      id: true, usuarioId: true, tecnicoId: true, equipamentoId: true, valor: true, papel: true, orcamentoId: true, ordemServicoId: true,
      orcamento: { select: { status: true } }, contrato: { select: { status: true } }, ordemServico: { select: { status: true } },
      lancamentos: { select: { valor: true, fechamento: { select: { situacao: true } } } },
    },
  });
  // D-34: na OS de garantia, a de quem fez o serviço original não tem mais nada previsto; sem nada pago, sai da lista
  const garantia = await semPagarPorGarantia(prisma, empresaId, todas);
  // O nome do equipamento de cada comissão do técnico ("Limpeza — Split da recepção"): equipamentoNoExtrato
  const equipIds = [...new Set(cs.map((c) => c.equipamentoId).filter(Boolean) as string[])];
  const equips = equipIds.length ? await prisma.equipamento.findMany({
    where: { id: { in: equipIds }, empresaId },
    select: { id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } },
  }) : [];
  const nomeEquip = (id: string | null) => {
    const e = id ? equips.find((x) => x.id === id) : null;
    return e ? equipamentoNoExtrato(e) : null;
  };
  const vendas = new Map<string, VendaNoExtrato>();
  for (const c of cs) {
    // COM-1.1: a do vendedor substituído não tem nada a receber; fica só o que já foi pago (o estorno da troca zera o resto)
    const substituida = ehSubstituida(c.papel);
    const s = situacaoNoExtrato(c, garantia.has(c.id));
    if ((substituida || garantia.has(c.id)) && !s.prevista && !s.liberada && !s.paga) continue;
    // COM-2: a do vendedor agrupa pelo orçamento; a do técnico, pela OS; COM-1.2: a do contrato, pelo contrato
    const chave = c.contratoId ? `ct:${c.contratoId}` : c.orcamentoId ?? `os:${c.ordemServicoId}`;
    let v = vendas.get(chave);
    if (!v) {
      if (c.contrato) {
        v = { chave, tipo: "CONTRATO", orcamentoId: null, codigo: c.contrato.numero, nome: "Contrato", cliente: c.contrato.cliente.nome, osNumero: null, prevista: 0, liberada: 0, paga: 0, itens: [] };
      } else if (c.orcamento) {
        const orc = c.orcamento;
        v = { chave, tipo: "VENDA", orcamentoId: c.orcamentoId, codigo: orc.codigo, nome: orc.nome, cliente: orc.cliente.nome, osNumero: orc.osGerada?.numero ?? null, prevista: 0, liberada: 0, paga: 0, itens: [] };
      } else {
        const os = c.ordemServico;
        v = { chave, tipo: "OS", orcamentoId: null, codigo: os?.chamadoNumero ?? os?.numero ?? "OS", nome: "Serviço executado", cliente: os?.cliente.nome ?? "", osNumero: null, prevista: 0, liberada: 0, paga: 0, itens: [] };
      }
    }
    v.prevista = round2(v.prevista + s.prevista); v.liberada = round2(v.liberada + s.liberada); v.paga = round2(v.paga + s.paga);
    if (!substituida) {
      const equip = nomeEquip(c.equipamentoId);
      v.itens.push({ descricao: equip ? `${c.descricao} — ${equip}` : c.descricao, regra: c.regraDescricao, valor: num(c.valor), ...(c.revisoes.length ? { emRevisao: true } : {}) });
    }
    vendas.set(chave, v);
  }
  const lista = [...vendas.values()];
  // COM-1.2: no contrato, as partes nascem juntas — o fechamento (ou a renovação) primeiro, depois as mensalidades em ordem
  const ordemDaParte = (d: string) => { const m = /(\d{2})\/(\d{4})$/.exec(d); return m ? `1${m[2]}${m[1]}` : `0${d}`; };
  for (const v of lista) if (v.tipo === "CONTRATO") v.itens.sort((a, b) => ordemDaParte(a.descricao).localeCompare(ordemDaParte(b.descricao)));
  const tot = todas.map((c) => situacaoNoExtrato(c, garantia.has(c.id)));
  return {
    vendas: lista,
    totais: {
      prevista: round2(tot.reduce((s, v) => s + v.prevista, 0)), liberada: round2(tot.reduce((s, v) => s + v.liberada, 0)), paga: round2(tot.reduce((s, v) => s + v.paga, 0)),
    },
  };
}

/** Quantas comissões a lista do extrato mostra (as mais recentes); os totais contam todas */
export const LIMITE_EXTRATO = 600;
const CONTRATO_ENCERRADO = ["CANCELADO", "ENCERRADO"];

/**
 * Prevista / Liberada / Paga de uma comissão no extrato. PJ4: a de origem MORTA (venda cancelada ou recusada, OS
 * cancelada, contrato cancelado ou encerrado) não tem mais nada previsto — só o que já foi liberado ou pago fica.
 */
function situacaoNoExtrato(c: {
  valor: unknown; papel: string; orcamentoId: string | null; ordemServicoId: string | null;
  orcamento: { status: string } | null; contrato: { status: string } | null; ordemServico: { status: string } | null;
  lancamentos: { valor: unknown; fechamento: { situacao: string } | null }[];
}, naoPaga = false) {
  const morta = (!!c.orcamento && !(VENDA_VIVA as readonly string[]).includes(c.orcamento.status))
    || (!c.orcamentoId && !!c.ordemServico && c.ordemServico.status === "CANCELADA")
    || (!!c.contrato && CONTRATO_ENCERRADO.includes(c.contrato.status));
  const semPrevisto = ehSubstituida(c.papel) || morta || naoPaga;
  const movs = c.lancamentos.map((l) => ({ valor: num(l.valor), pago: l.fechamento?.situacao === "FECHADO" }));
  const s = situacaoDaComissao(num(c.valor), movs);
  return semPrevisto ? { ...s, prevista: 0 } : s;
}

/* ───────── o relatório do mês: por data de emissão ou por data de recebimento ───────── */

export interface VendaNoRelatorio {
  /** O orçamento (vendedor) ou "os:<id>" (técnico, COM-2) */
  chave: string;
  orcamentoId: string | null; codigo: string; nome: string; cliente: string; data: string; valor: number;
  /** QA-59: a OS dividida entre mais de uma pessoa — quem entrou na divisão e quanto */
  equipe?: { nome: string; valor: number }[];
}
export interface PessoaNoRelatorio { usuarioId: string | null; nome: string; valor: number; vendas: VendaNoRelatorio[] }
export interface RelatorioComissoes { competencia: string; vista: Vista; quando: Quando; pessoas: PessoaNoRelatorio[]; total: number }

/**
 * As comissões do mês vistas por uma das datas — só LEITURA (o que o fechamento paga segue o "quando é devida"):
 *  - EMISSÃO (COM-1.1): a parte de cada comissão do VENDEDOR coberta pelas faturas vivas da venda EMITIDAS no mês (a
 *    data da fatura/NF, como no OMIE — não a aprovação). Venda viva sem fatura emitida não aparece. A do TÉCNICO
 *    (COM-2), que não tem fatura própria, entra inteira no mês em que nasceu (equipamento atendido com o relatório
 *    completo), de OS não cancelada;
 *  - RECEBIMENTO: a parte de cada comissão coberta pelo dinheiro que entrou no mês (recebimento a recebimento) — da
 *    venda, ou da OS no caso do técnico.
 * Sem `vista`, abre na do "quando é devida" da empresa.
 */
export async function relatorioDeComissoes(empresaId: string, competencia: string, vista?: Vista): Promise<RelatorioComissoes> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoQuando: true } });
  const quando = ((cfg?.comissaoQuando as Quando | undefined) ?? "RECEBIMENTO");
  const v: Vista = vista ?? vistaPadrao(quando);
  const ini = inicioDaCompetencia(competencia), fim = fimDaCompetencia(competencia);
  const nascidas = await prisma.comissao.findMany({
    where: {
      // COM-1.2: o contrato tem a conta própria (abaixo) — o gatilho dele é sempre o recebimento
      empresaId, ...valendo, contratoId: null,
      // A do técnico com o retorno confirmado, ou de OS cancelada, foi estornada: não entra em nenhuma vista
      revisoes: { none: { situacao: "ESTORNAR" } },
      OR: [
        v === "EMISSAO" ? { orcamento: { status: { in: [...VENDA_VIVA] } } } : { orcamentoId: { not: null } },
        {
          ordemServicoId: { not: null }, ordemServico: { status: { not: "CANCELADA" } },
          // PJ4.2b (decisão 3): o nascimento é um instante — o mês em Brasília
          ...(v === "EMISSAO" ? { criadoEm: { gte: inicioDaCompetenciaBR(competencia), lt: fimDaCompetenciaBR(competencia) } } : {}),
        },
      ],
    },
    select: {
      id: true, equipamentoId: true, orcamentoId: true, ordemServicoId: true, usuarioId: true, tecnicoId: true, beneficiarioNome: true, valor: true, criadoEm: true,
      lancamentos: { where: { fechamentoId: { not: null } }, select: { valor: true } },
      orcamento: { select: { codigo: true, nome: true, totalGeral: true, cliente: { select: { nome: true } } } },
      ordemServico: { select: { numero: true, chamadoNumero: true, cliente: { select: { nome: true } }, itensOrcamento: { select: { valorTotal: true } } } },
    },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  // D-34: a que a OS de garantia não paga sai do relatório; a que já foi paga num fechamento continua
  const garantia = await semPagarPorGarantia(prisma, empresaId, nascidas);
  const cs = nascidas.filter((c) => !garantia.has(c.id) || c.lancamentos.reduce((s, l) => s + num(l.valor), 0) > 0);
  interface Origem { orcamentoId: string | null; osId: string | null; codigo: string; nome: string; cliente: string; total: number }
  const porVenda = new Map<string, { o: Origem; data: Date; porPessoa: Map<string, { nome: string; usuarioId: string | null; valores: number[] }> }>();
  for (const c of cs) {
    const chave = c.orcamentoId ?? `os:${c.ordemServicoId}`;
    const origem: Origem = c.orcamento
      ? { orcamentoId: c.orcamentoId, osId: null, codigo: c.orcamento.codigo, nome: c.orcamento.nome, cliente: c.orcamento.cliente.nome, total: num(c.orcamento.totalGeral) }
      : {
        orcamentoId: null, osId: c.ordemServicoId, codigo: c.ordemServico?.chamadoNumero ?? c.ordemServico?.numero ?? "OS", nome: "Serviço executado",
        cliente: c.ordemServico?.cliente.nome ?? "", total: (c.ordemServico?.itensOrcamento ?? []).reduce((s, l) => s + num(l.valorTotal), 0),
      };
    const ven = porVenda.get(chave) ?? { o: origem, data: c.criadoEm, porPessoa: new Map() };
    // QA-59: sem login, a pessoa é o colaborador (no nome dele)
    const k = chaveDaPessoa(c) ?? `nome:${c.beneficiarioNome}`;
    const p = ven.porPessoa.get(k) ?? { nome: c.beneficiarioNome, usuarioId: c.usuarioId, valores: [] };
    p.valores.push(num(c.valor));
    ven.porPessoa.set(k, p);
    porVenda.set(chave, ven);
  }
  const pessoas = new Map<string, PessoaNoRelatorio>();
  const vendas = [...porVenda];
  const recebidos = v === "RECEBIMENTO" ? await recebimentosDasOrigens(prisma, empresaId, vendas.map(([, { o }]) => (o.orcamentoId ? { orcamentoId: o.orcamentoId } : { osId: o.osId }))) : [];
  const faturasDe = v === "RECEBIMENTO" ? null : await faturasDasVendas(prisma, empresaId, vendas.flatMap(([, { o }]) => o.orcamentoId ?? []));
  for (const [n, [chave, ven]] of vendas.entries()) {
    let fracoes: FracoesDoPeriodo = { antes: 0, ate: 1 };
    let data = ven.data;
    if (v === "RECEBIMENTO") {
      const rec = recebidos[n];
      fracoes = fracoesDoPeriodo(rec.entradas, baseRecebida(ven.o.total, rec), ini, fim);
      if (fracoes.ate <= fracoes.antes) continue;
      const noMes = rec.entradas.filter((e) => noPeriodo(e.data, ini, fim));
      data = noMes[noMes.length - 1]?.data ?? data;
    } else if (ven.o.orcamentoId) {
      // EMISSÃO do vendedor (COM-1.1): a parte coberta pelas faturas emitidas no mês
      const fs = faturasDe!.get(ven.o.orcamentoId)!;
      fracoes = fracoesEmitidas(fs, ven.o.total, ini, fim);
      if (fracoes.ate <= fracoes.antes) continue;
      data = ultimaEmissaoNoPeriodo(fs, ini, fim) ?? data;
    }
    // EMISSÃO do técnico (COM-2): a consulta já trouxe só as nascidas no mês, inteiras
    // Comissão a comissão, pelo acumulado: o mesmo centavo que o fechamento paga em cada mês
    const partes = [...ven.porPessoa].map(([k, p]) => ({ k, p, valor: round2(p.valores.reduce((s, x) => s + valorNoPeriodo(x, fracoes), 0)) })).filter((x) => x.valor > 0);
    // QA-59: a OS do técnico dividida entre mais de um: quem entrou na divisão e quanto (a mesma lista em cada um)
    const equipe = ven.o.osId && partes.length > 1 ? partes.map((x) => ({ nome: x.p.nome, valor: x.valor })).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR")) : undefined;
    for (const { k, p, valor } of partes) {
      const linha = pessoas.get(k) ?? { usuarioId: p.usuarioId, nome: p.nome, valor: 0, vendas: [] };
      linha.valor = round2(linha.valor + valor);
      linha.vendas.push({ chave, orcamentoId: ven.o.orcamentoId, codigo: ven.o.codigo, nome: ven.o.nome, cliente: ven.o.cliente, data: data.toISOString(), valor, ...(equipe ? { equipe } : {}) });
      pessoas.set(k, linha);
    }
  }
  // COM-1.2 — o CONTRATO nas duas vistas: o que foi liberado (menos o estornado) no mês, pelas mensalidades recebidas
  // (a comissão de contrato é sempre pelo recebimento; o par do teto não conta: é só o fechamento empurrando o excedente)
  const movsCt = await prisma.comissaoLancamento.findMany({
    where: { empresaId, OR: dentroDaCompetencia(competencia).map((data) => ({ data })), tetoCompetencia: null, comissao: { contratoId: { not: null } } },
    select: { valor: true, data: true, usuarioId: true, comissao: { select: { contratoId: true, beneficiarioNome: true, contrato: { select: { numero: true, cliente: { select: { nome: true } } } } } } },
    orderBy: [{ data: "asc" }, { id: "asc" }],
  });
  const porContrato = new Map<string, { k: string; usuarioId: string | null; nome: string; contratoId: string; numero: string; cliente: string; valor: number; data: Date }>();
  for (const m of movsCt) {
    const k = m.usuarioId ?? `nome:${m.comissao.beneficiarioNome}`;
    const chave = `${k}|${m.comissao.contratoId}`;
    const a = porContrato.get(chave) ?? { k, usuarioId: m.usuarioId, nome: m.comissao.beneficiarioNome, contratoId: m.comissao.contratoId!, numero: m.comissao.contrato?.numero ?? "Contrato", cliente: m.comissao.contrato?.cliente.nome ?? "", valor: 0, data: m.data };
    a.valor += num(m.valor); a.data = m.data;
    porContrato.set(chave, a);
  }
  for (const a of porContrato.values()) {
    const valor = round2(a.valor);
    if (valor <= 0) continue;
    const linha = pessoas.get(a.k) ?? { usuarioId: a.usuarioId, nome: a.nome, valor: 0, vendas: [] };
    linha.valor = round2(linha.valor + valor);
    linha.vendas.push({ chave: `ct:${a.contratoId}`, orcamentoId: null, codigo: a.numero, nome: "Contrato", cliente: a.cliente, data: a.data.toISOString(), valor });
    pessoas.set(a.k, linha);
  }
  const lista = [...pessoas.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { competencia, vista: v, quando, pessoas: lista, total: round2(lista.reduce((s, p) => s + p.valor, 0)) };
}

/**
 * Chamado logo depois de o orçamento ser APROVADO (link do cliente ou equipe): gera as comissões. Nunca derruba a
 * aprovação — se falhar, fica no log (a aprovação do cliente vale mais que a conta da comissão).
 */
export async function comissoesNaAprovacao(empresaId: string, orcamentoId: string): Promise<void> {
  try {
    await gerarComissoesDoOrcamento(empresaId, orcamentoId);
  } catch (e) {
    console.error("[comissoes] falha ao gerar as comissões do orçamento", orcamentoId, e);
  }
}

/* ───────── trocar o vendedor ───────── */

export const MSG_VENDEDOR_INVALIDO = "Escolha um usuário ativo desta empresa.";
export const MSG_MESMO_VENDEDOR = "Este já é o vendedor do orçamento.";
export const msgComissaoPaga = (competencia: string) =>
  `A comissão desta venda já foi paga no fechamento de ${competencia.slice(5, 7)}/${competencia.slice(0, 4)}: a troca de vendedor não pode mudar o que já foi pago. Fale com o financeiro.`;

/** A competência do fechamento FECHADO que já pagou comissão desta venda (null = nada pago) */
async function competenciaPaga(tx: Tx, empresaId: string, orcamentoId: string): Promise<string | null> {
  const pago = await tx.comissaoLancamento.findFirst({
    where: { empresaId, comissao: { orcamentoId, ...valendo }, fechamento: { situacao: "FECHADO" } },
    select: { fechamento: { select: { competencia: true } } },
  });
  return pago?.fechamento?.competencia ?? null;
}

/**
 * Refaz as comissões da venda (outro vendedor ou outro valor): o que nunca foi liberado some; o que já foi é ESTORNADO
 * e fica no histórico; as novas nascem com o "quando" que a venda já tinha. Dentro da transação de quem chama, com a
 * trava da empresa (travarEmpresa) e a conferência do que já foi pago feitas antes.
 */
async function refazerComissoes(tx: Tx, empresaId: string, orcamentoId: string, motivo: string): Promise<void> {
  const antigas = await tx.comissao.findMany({
    where: { empresaId, orcamentoId, ...valendo },
    select: { id: true, usuarioId: true, quando: true, liquidaImpostos: true, lancamentos: { select: { valor: true } } },
  });
  const agora = new Date();
  if (!antigas.length) return comissaoDeQuemNaoTinha(tx, empresaId, orcamentoId, agora);
  const comMovimento = antigas.filter((c) => c.lancamentos.length);
  await tx.comissao.deleteMany({ where: { id: { in: antigas.filter((c) => !c.lancamentos.length).map((c) => c.id) } } });
  const estornos = comMovimento
    .map((c) => ({ c, saldo: round2(c.lancamentos.reduce((s, l) => s + num(l.valor), 0)) }))
    .filter((x) => Math.abs(x.saldo) >= 0.01)
    .map((x) => ({ empresaId, comissaoId: x.c.id, usuarioId: x.c.usuarioId, tipo: x.saldo > 0 ? "ESTORNO" : "LIBERACAO", valor: -x.saldo, data: agora, motivo }));
  if (estornos.length) await tx.comissaoLancamento.createMany({ data: estornos });
  if (comMovimento.length) await tx.comissao.updateMany({ where: { id: { in: comMovimento.map((c) => c.id) } }, data: { papel: PAPEL_SUBSTITUIDO } });
  await gerarComissoesDoOrcamento(empresaId, orcamentoId, agora, { tx, quando: antigas[0].quando as Quando, liquidaImpostos: antigas[0].liquidaImpostos });
}

/**
 * A venda sem comissão nenhuma (o vendedor de antes não tinha regra, ou o item com regra só entrou agora): o novo
 * vendedor, ou o item novo, ganha a dele. Só a venda aprovada quando a empresa já pagava comissão: a de antes da
 * primeira regra continua sem (nada retroativo).
 */
async function comissaoDeQuemNaoTinha(tx: Tx, empresaId: string, orcamentoId: string, agora: Date): Promise<void> {
  const [aprovacao, primeiraRegra] = await Promise.all([
    tx.orcamentoEvento.findFirst({ where: { orcamentoId, tipo: "APROVADO" }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }),
    tx.comissaoRegra.findFirst({ where: { empresaId, papel: "VENDEDOR", sobreTipo: { not: "CONTRATOS" } }, orderBy: { criadoEm: "asc" }, select: { criadoEm: true } }),
  ]);
  if (aprovacao && primeiraRegra && primeiraRegra.criadoEm <= aprovacao.criadoEm) await gerarComissoesDoOrcamento(empresaId, orcamentoId, agora, { tx });
}

const MOTIVO_VENDA_EDITADA = "Venda editada";

/** Antes de mudar o valor da venda aprovada (transação de quem chama): tranca o recálculo e recusa se já houve pagamento */
export async function travarComissaoDaVenda(tx: Tx, empresaId: string, orcamentoId: string): Promise<string | null> {
  await travarEmpresa(tx, empresaId);
  const paga = await competenciaPaga(tx, empresaId, orcamentoId);
  return paga ? `A comissão desta venda já foi paga no fechamento de ${paga.slice(5, 7)}/${paga.slice(0, 4)}: o valor não muda mais.` : null;
}

/** Depois de gravar os itens novos da venda aprovada: a comissão acompanha o valor */
export const comissoesDaVendaEditada = (tx: Tx, empresaId: string, orcamentoId: string) => refazerComissoes(tx, empresaId, orcamentoId, MOTIVO_VENDA_EDITADA);

/**
 * TROCA o vendedor do orçamento (só quem tem "Trocar vendedor": a rota confere): o novo segue para a OS gerada e
 * para as faturas da venda; a trilha registra quem, de quem para quem e o motivo.
 * COM-1.1 — com a comissão já liberada, a troca vale (com o motivo), tudo NA MESMA TRANSAÇÃO: o que foi liberado
 * para o antigo é ESTORNADO ("Troca de vendedor"), a comissão dele fica como "substituída" (histórico) e o novo
 * ganha a dele (regras de hoje, o mesmo "quando" congelado), já liberada no que for devido. Se algo da comissão
 * já entrou num fechamento FECHADO (pago), a troca é recusada. Comissão sem nada liberado é simplesmente refeita.
 */
export async function trocarVendedor(o: { empresaId: string; orcamentoId: string; vendedorId: string; motivo: string; quem: { id: string; nome: string } }):
  Promise<{ ok: true; vendedor: { id: string; nome: string } } | { ok: false; status: number; erro: string }> {
  const orc = await prisma.orcamento.findFirst({ where: { id: o.orcamentoId, empresaId: o.empresaId }, select: { id: true, status: true, vendedorId: true, vendedor: { select: { nome: true } } } });
  if (!orc) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." };
  const novo = await prisma.usuario.findFirst({ where: { id: o.vendedorId, empresaId: o.empresaId, ativo: true }, select: { id: true, nome: true } });
  if (!novo) return { ok: false, status: 400, erro: MSG_VENDEDOR_INVALIDO };
  if (orc.vendedorId === novo.id) return { ok: false, status: 400, erro: MSG_MESMO_VENDEDOR };
  const recusa = await prisma.$transaction(async (tx) => {
    // A mesma trava do recálculo e do fechamento: ninguém libera nem fecha no meio da troca
    await travarEmpresa(tx, o.empresaId);
    const paga = await competenciaPaga(tx, o.empresaId, orc.id);
    if (paga) return msgComissaoPaga(paga);
    await tx.orcamento.update({ where: { id: orc.id }, data: { vendedorId: novo.id } });
    await tx.ordemServico.updateMany({ where: { empresaId: o.empresaId, orcamentoOrigemId: orc.id }, data: { vendedorId: novo.id } });
    await tx.medicao.updateMany({ where: { empresaId: o.empresaId, itens: { some: { orcamentoId: orc.id } } }, data: { vendedorId: novo.id } });
    await tx.orcamentoEvento.create({
      data: {
        empresaId: o.empresaId, orcamentoId: orc.id, tipo: "VENDEDOR", usuarioId: o.quem.id,
        detalhe: `Vendedor: ${orc.vendedor?.nome ?? "sem vendedor"} → ${novo.nome}. Motivo: ${o.motivo.trim()}`.slice(0, 500),
      },
    });
    // A do novo vendedor nasce aqui mesmo, com o "quando" que a venda já tinha, e libera o que for devido
    await refazerComissoes(tx, o.empresaId, orc.id, MOTIVO_TROCA);
    return null;
  }, { timeout: 60_000 });
  if (recusa) return { ok: false, status: 409, erro: recusa };
  return { ok: true, vendedor: novo };
}

/* ───────── a configuração (Configurações › Comissões) ───────── */

export const MSG_REGRA_REPETIDA = "Já existe uma regra ativa para a mesma pessoa/cargo e o mesmo alvo. Edite a que existe.";
export const MSG_REFERENCIA = "Pessoa, cargo ou serviço não encontrado nesta empresa. Atualize a página.";

/** A tela de Comissões: as regras (com os nomes), a configuração da empresa e as opções dos seletores */
export async function telaDeComissoes(empresaId: string) {
  const { tetosDaEmpresa } = await import("./executor-server");
  const [regras, cfg, pessoas, cargos, servicos, tiposOs, tiposRetorno, tetos, retornoDias] = await Promise.all([
    prisma.comissaoRegra.findMany({
      where: { empresaId }, orderBy: [{ ativo: "desc" }, { criadoEm: "asc" }, { id: "asc" }],
      select: {
        id: true, quemTipo: true, usuarioId: true, cargoId: true, papel: true, sobreTipo: true, categoria: true, servicoId: true, base: true, valor: true, ativo: true,
        divisao: true, divisaoCargos: true, tipoContrato: true, meses: true, usuario: { select: { nome: true } }, cargo: { select: { nome: true } }, servico: { select: { nome: true } },
      },
    }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoQuando: true, comissaoLiquidaImpostos: true, comissaoVencimentoTipo: true, comissaoVencimentoDia: true, comissaoExecutorQuando: true, comissaoRenovacaoGera: true } }),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.cargo.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.servico.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, categoria: true } }),
    prisma.tipoOs.findMany({ where: { empresaId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, ativo: true } }),
    prisma.desempenhoTipoRetorno.findMany({ where: { empresaId }, select: { tipoOsId: true } }),
    tetosDaEmpresa(empresaId),
    // CF-10: o prazo do retorno é o do Desempenho (um valor só)
    retornoDiasDaEmpresa(empresaId),
  ]);
  const categorias = [...new Set(servicos.map((s) => s.categoria?.trim()).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const marcados = new Set(tiposRetorno.map((t) => t.tipoOsId));
  return {
    regras: regras.map((r) => ({
      id: r.id, quemTipo: r.quemTipo, usuarioId: r.usuarioId, cargoId: r.cargoId, papel: r.papel, sobreTipo: r.sobreTipo, categoria: r.categoria, servicoId: r.servicoId,
      base: r.base, valor: num(r.valor), ativo: r.ativo, nomes: { pessoa: r.usuario?.nome ?? null, cargo: r.cargo?.nome ?? null, servico: r.servico?.nome ?? null },
      divisao: (r.divisao ?? "IGUAL") as RegraComissao["divisao"], divisaoCargos: lerDivisaoCargos(r.divisaoCargos),
      tipoContrato: (r.tipoContrato ?? null) as RegraComissao["tipoContrato"], meses: r.meses,
    })),
    config: {
      quando: (cfg?.comissaoQuando ?? "RECEBIMENTO") as Quando, liquidaImpostos: cfg?.comissaoLiquidaImpostos ?? false,
      vencimento: lerVencimento(cfg?.comissaoVencimentoTipo, cfg?.comissaoVencimentoDia),
      // COM-2: o técnico e os tipos de OS que contam como retorno (a mesma lista do Desempenho)
      executorQuando: (cfg?.comissaoExecutorQuando ?? "CONCLUSAO_OS") as QuandoExecutor, retornoDias,
      tiposRetorno: tiposRetorno.map((t) => t.tipoOsId),
      // COM-1.2: a renovação do contrato abre um ciclo novo de comissão
      renovacaoGera: cfg?.comissaoRenovacaoGera ?? false,
    },
    opcoes: { pessoas, cargos, servicos: servicos.map((s) => ({ id: s.id, nome: s.nome })), categorias,
      // Tipo inativo só aparece se já estava marcado (para poder desmarcar), como no Desempenho
      tiposOs: tiposOs.filter((t) => t.ativo || marcados.has(t.id)),
    },
    tetos,
  };
}

/** A configuração gravada no formato que a tela manda (para conferir se outra pessoa mudou) */
export async function configParaGravar(empresaId: string) {
  const [cfg, tipos, retornoDias] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoQuando: true, comissaoLiquidaImpostos: true, comissaoVencimentoTipo: true, comissaoVencimentoDia: true, comissaoExecutorQuando: true, comissaoRenovacaoGera: true } }),
    prisma.desempenhoTipoRetorno.findMany({ where: { empresaId }, select: { tipoOsId: true } }),
    retornoDiasDaEmpresa(empresaId),
  ]);
  const vencimento = lerVencimento(cfg?.comissaoVencimentoTipo, cfg?.comissaoVencimentoDia);
  return {
    quando: cfg?.comissaoQuando ?? "RECEBIMENTO", liquidaImpostos: cfg?.comissaoLiquidaImpostos ?? false, vencimentoTipo: vencimento.tipo, vencimentoDia: vencimento.dia,
    executorQuando: cfg?.comissaoExecutorQuando ?? "CONCLUSAO_OS", tiposRetorno: tipos.map((t) => t.tipoOsId).sort(), renovacaoGera: cfg?.comissaoRenovacaoGera ?? false, retornoDias,
  };
}

/** Grava (cria ou edita) uma regra: as referências precisam ser da empresa e não pode haver outra ativa com a mesma chave. */
export async function salvarRegra(empresaId: string, dados: ReturnType<typeof normalizarRegra>, o: { id?: string; criadoPorId?: string; usuarioId?: string | null; manterAtivo?: boolean } = {}):
  Promise<{ ok: true; id: string } | { ok: false; status: number; erro: string }> {
  const atual = o.id ? await prisma.comissaoRegra.findFirst({ where: { id: o.id, empresaId }, select: { id: true, ativo: true, base: true, meses: true } }) : null;
  if (o.id && !atual) return { ok: false, status: 404, erro: "Regra não encontrada. Atualize a página." };
  // PJ4: editar uma regra desativada sem mandar "ativo" não a reativa sozinha
  if (atual && o.manterAtivo) dados = { ...dados, ativo: atual.ativo };
  const [u, c, s] = await Promise.all([
    dados.usuarioId ? prisma.usuario.count({ where: { id: dados.usuarioId, empresaId } }) : 1,
    dados.cargoId ? prisma.cargo.count({ where: { id: dados.cargoId, empresaId } }) : 1,
    dados.servicoId ? prisma.servico.count({ where: { id: dados.servicoId, empresaId } }) : 1,
  ]);
  if (!u || !c || !s) return { ok: false, status: 400, erro: MSG_REFERENCIA };
  // COM-2: os cargos da divisão "% por cargo" também precisam ser desta empresa
  const cargosDivisao = Object.keys(dados.divisaoCargos ?? {});
  if (cargosDivisao.length && (await prisma.cargo.count({ where: { empresaId, id: { in: cargosDivisao } } })) !== cargosDivisao.length) return { ok: false, status: 400, erro: MSG_REFERENCIA };
  if (dados.ativo) {
    const outras = await prisma.comissaoRegra.findMany({ where: { empresaId, ativo: true, ...(o.id ? { id: { not: o.id } } : {}) }, select: { papel: true, quemTipo: true, usuarioId: true, cargoId: true, sobreTipo: true, servicoId: true, categoria: true, tipoContrato: true, base: true } });
    const chave = chaveDaRegra(dados as Parameters<typeof chaveDaRegra>[0]);
    if (outras.some((r) => chaveDaRegra(r as Parameters<typeof chaveDaRegra>[0]) === chave)) return { ok: false, status: 409, erro: MSG_REGRA_REPETIDA };
  }
  const gravar = { ...dados, divisaoCargos: dados.divisaoCargos ?? Prisma.DbNull };
  const antes = o.id ? await regraParaTrilha(empresaId, o.id) : null;
  if (o.id) {
    // PJ4.2b (decisão 5): desativar a regra "enquanto ativo" do contrato — antes, as mensalidades que os contratos já
    // cobram ganham a sua comissão (as já criadas seguem); dali em diante, as que o contrato passar a cobrar não geram
    if (atual?.ativo && !dados.ativo && atual.base === "PERC_MENSALIDADE" && atual.meses === 0) {
      const { sincronizarContratos } = await import("./contrato-server");
      await sincronizarContratos(empresaId);
    }
    await prisma.comissaoRegra.update({ where: { id: o.id }, data: gravar });
    const depois = await regraParaTrilha(empresaId, o.id);
    const mudancas = [
      mudou("Regra", antes?.descricao, depois?.descricao), mudou("Papel", antes?.papel, depois?.papel),
      mudou("Divisão", antes?.divisao, depois?.divisao), mudou("Situação", antes?.situacao, depois?.situacao),
    ].filter((m): m is string => !!m);
    if (mudancas.length) await registrarTrilha({ empresaId, usuarioId: o.usuarioId, grupo: "COMISSAO", acao: "Alterou a regra de comissão", nome: antes?.descricao, mudancas });
    return { ok: true, id: o.id };
  }
  const r = await prisma.comissaoRegra.create({ data: { ...gravar, empresaId, criadoPorId: o.criadoPorId ?? null }, select: { id: true } });
  const nova = await regraParaTrilha(empresaId, r.id);
  await registrarTrilha({ empresaId, usuarioId: o.criadoPorId, grupo: "COMISSAO", acao: "Criou a regra de comissão", nome: nova?.descricao, mudancas: [`Papel: ${nova?.papel ?? ""}`] });
  return { ok: true, id: r.id };
}

/** A regra em texto, para o antes e o depois da trilha */
async function regraParaTrilha(empresaId: string, id: string) {
  const r = await prisma.comissaoRegra.findFirst({
    where: { id, empresaId }, include: { usuario: { select: { nome: true } }, cargo: { select: { nome: true } }, servico: { select: { nome: true } } },
  });
  if (!r) return null;
  const divisao = Object.values((r.divisaoCargos ?? {}) as Record<string, number>).map((v) => `${v}%`).join(", ");
  return {
    descricao: descricaoDaRegra(r as unknown as RegraComissao, { pessoa: r.usuario?.nome, cargo: r.cargo?.nome, servico: r.servico?.nome }),
    papel: ROTULO_PAPEL[r.papel as Papel] ?? r.papel, situacao: r.ativo ? "Ativa" : "Inativa",
    divisao: `${ROTULO_DIVISAO[r.divisao as Divisao] ?? r.divisao}${divisao ? ` (${divisao})` : ""}`,
  };
}
