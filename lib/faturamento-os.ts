import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emLotesDeIds } from "@/lib/lotes-ids";
import { materialPeloContrato, type ContratoDoMaterial } from "@/lib/contratos/materiais-campo";
import { precosAprovadosNaOs } from "@/lib/faturamento/fatura";

export interface MedicaoDaOs {
  id: string;
  numero: string;
  tokenPublico: string | null;
  /** Fatura avulsa ("Faturar") — aparece como "Fatura AAAA-NNNN" */
  avulsa: boolean;
}

type Db = Prisma.TransactionClient | typeof prisma;
const VIVA = { status: { not: "CANCELADA" as const } };
/** Quantas OS por consulta no lote (o Postgres aceita até 32 mil parâmetros) */
const LOTE_OS = 5000;
/** Medição viva — fora a que está sendo editada (ela pode manter os próprios itens) */
const viva = (ignorar?: string) => (ignorar ? { ...VIVA, id: { not: ignorar } } : VIVA);
const SELECT_MED = { id: true, numero: true, tokenPublico: true, avulsa: true } as const;

/**
 * Fonte ÚNICA da trava de faturamento da OS (F1/C7): a OS já entrou em alguma medição VIVA?
 * Enxerga os três caminhos — itens da OS numa medição (MedicaoItem), o documento integrado
 * (relatório MEDICAO_COMPLETA com medição vinculada) e o orçamento de ORIGEM da OS (o "Gerar OS"
 * copia os itens dele) já faturado direto (fatura única / medição manual). Medição CANCELADA não
 * conta (F4): cancelou, a OS volta a poder ser faturada.
 */
export async function osJaFaturada(osId: string, db: Db = prisma, ignorar?: string): Promise<MedicaoDaOs | null> {
  const [item, relatorio, origem] = await Promise.all([
    db.medicaoItem.findFirst({ where: { ordemServicoId: osId, medicao: viva(ignorar) }, select: { medicao: { select: SELECT_MED } } }),
    db.relatorioOs.findFirst({
      where: { ordemServicoId: osId, escopo: "MEDICAO_COMPLETA", medicao: { is: viva(ignorar) } },
      select: { medicao: { select: SELECT_MED } },
    }),
    db.medicaoItem.findFirst({
      where: { medicao: viva(ignorar), orcamento: { is: { osGerada: { is: { id: osId } } } } },
      select: { medicao: { select: SELECT_MED } },
    }),
  ]);
  return item?.medicao ?? relatorio?.medicao ?? origem?.medicao ?? null;
}

/**
 * A fatura viva que cobra o material de campo da OS de contrato: na "Cobrança à parte" e no "Junto na fatura do mês" a linha
 * aponta para o item da OS, e não para a OS, então a `osJaFaturada` não a vê. Não impede faturar o resto da OS; impede
 * cancelar a OS, marcar como garantia e mexer no item cobrado. Com `item`, só o daquele item (ou do uso em campo dele).
 */
export async function materialJaFaturado(osId: string, item: { id?: string; materialCampoId?: string } = {}, db: Db = prisma): Promise<MedicaoDaOs | null> {
  const linha = await db.medicaoItem.findFirst({
    where: { medicao: VIVA, osItem: { is: { ...item, ordemServicoId: osId } } }, select: { medicao: { select: SELECT_MED } },
  });
  return linha?.medicao ?? null;
}

/**
 * Quais destas OS já estão faturadas (o mesmo critério de `osJaFaturada`, os três caminhos, medição cancelada fora):
 * três consultas por lote no lugar de três por OS.
 */
export async function osJaFaturadasEmLote(osIds: string[], db: Db = prisma): Promise<Set<string>> {
  const saida = new Set<string>();
  const unicos = [...new Set(osIds)];
  for (let i = 0; i < unicos.length; i += LOTE_OS) {
    const lote = unicos.slice(i, i + LOTE_OS);
    const [itens, relatorios, origens] = await Promise.all([
      db.medicaoItem.findMany({ where: { ordemServicoId: { in: lote }, medicao: viva() }, select: { ordemServicoId: true } }),
      db.relatorioOs.findMany({ where: { ordemServicoId: { in: lote }, escopo: "MEDICAO_COMPLETA", medicao: { is: viva() } }, select: { ordemServicoId: true } }),
      db.medicaoItem.findMany({ where: { medicao: viva(), orcamento: { is: { osGerada: { is: { id: { in: lote } } } } } }, select: { orcamento: { select: { osGerada: { select: { id: true } } } } } }),
    ]);
    for (const x of itens) if (x.ordemServicoId) saida.add(x.ordemServicoId);
    for (const x of relatorios) if (x.ordemServicoId) saida.add(x.ordemServicoId);
    for (const x of origens) if (x.orcamento?.osGerada?.id) saida.add(x.orcamento.osGerada.id);
  }
  return saida;
}

/**
 * O orçamento já foi faturado? Direto (item da medição aponta para ele) ou pela OS gerada dele
 * (os itens do orçamento foram copiados para a OS — faturar os dois cobraria o mesmo serviço 2×).
 */
export async function orcamentoJaFaturado(orcamentoId: string, db: Db = prisma, ignorar?: string): Promise<MedicaoDaOs | null> {
  const direto = await db.medicaoItem.findFirst({ where: { orcamentoId, medicao: viva(ignorar) }, select: { medicao: { select: SELECT_MED } } });
  if (direto) return direto.medicao;
  const os = await db.ordemServico.findFirst({ where: { orcamentoOrigemId: orcamentoId }, select: { id: true } });
  return os ? osJaFaturada(os.id, db, ignorar) : null;
}

/**
 * Dos orçamentos dados, os que têm alguma medição viva, pelos mesmos caminhos de `orcamentoJaFaturado` (item do
 * orçamento, item da OS gerada, relatório integrado da OS gerada). Uma consulta para a lista inteira: quem percorre
 * centenas de orçamentos só pergunta um a um dos que estão aqui.
 */
export async function orcamentosComFatura(orcamentoIds: readonly string[], db: Db = prisma): Promise<Set<string>> {
  if (!orcamentoIds.length) return new Set();
  const achados = await db.orcamento.findMany({
    where: {
      id: { in: [...orcamentoIds] },
      OR: [
        { medicaoItens: { some: { medicao: VIVA } } },
        { osGerada: { is: { medicaoItens: { some: { medicao: VIVA } } } } },
        { osGerada: { is: { relatorios: { some: { escopo: "MEDICAO_COMPLETA", medicao: { is: VIVA } } } } } },
      ],
    },
    select: { id: true },
  });
  return new Set(achados.map((o) => o.id));
}

/**
 * Trava (a): dentro de uma transação, tranca as OS e os orçamentos que vão para uma medição (dois
 * cliques/duas abas/dois caminhos ao mesmo tempo esperam na fila) e devolve os que JÁ estão numa
 * medição viva. Quem chama recusa (ou pula) esses e só então cria a medição — na mesma transação.
 */
export async function travarParaFaturar(tx: Prisma.TransactionClient, o: {
  osIds?: (string | null | undefined)[]; orcamentoIds?: (string | null | undefined)[];
  /** Edição de uma medição: os itens dela mesma não contam como "já faturado" */
  ignorarMedicaoId?: string;
}) {
  const osIds = [...new Set((o.osIds ?? []).filter(Boolean))].sort() as string[];
  const orcIds = [...new Set((o.orcamentoIds ?? []).filter(Boolean))].sort() as string[];
  // Orçamento de origem das OS também entra na fila (o caminho "orçamento direto" disputa com a OS)
  const origens = osIds.length
    ? (await tx.ordemServico.findMany({ where: { id: { in: osIds } }, select: { orcamentoOrigemId: true } })).map((x) => x.orcamentoOrigemId)
    : [];
  const todosOrc = [...new Set([...orcIds, ...origens.filter(Boolean)])].sort() as string[];
  // Ordem fixa (orçamentos e depois OS, por id) evita impasse entre dois faturamentos cruzados
  if (todosOrc.length) await tx.$queryRaw`SELECT id FROM orcamentos WHERE id IN (${Prisma.join(todosOrc)}) ORDER BY id FOR UPDATE`;
  if (osIds.length) await tx.$queryRaw`SELECT id FROM ordens_servico WHERE id IN (${Prisma.join(osIds)}) ORDER BY id FOR UPDATE`;
  const os: { id: string; medicao: MedicaoDaOs }[] = [];
  for (const id of osIds) { const m = await osJaFaturada(id, tx, o.ignorarMedicaoId); if (m) os.push({ id, medicao: m }); }
  const orcamentos: { id: string; medicao: MedicaoDaOs }[] = [];
  for (const id of orcIds) { const m = await orcamentoJaFaturado(id, tx, o.ignorarMedicaoId); if (m) orcamentos.push({ id, medicao: m }); }
  return { os, orcamentos };
}

/**
 * O que a OS tem PARA faturar (itens executados + adicionais marcados "Cobrar" com preço).
 * A mensalidade do contrato NUNCA entra aqui: ela é cobrada pelo faturamento mensal do contrato.
 * `aoConcluir`: só para mostrar o valor antes de concluir; a conclusão marca todos os itens como executados.
 */
export async function itensFaturaveisDaOs(osId: string, op: { aoConcluir?: boolean } = {}) {
  const [executados, adicionais, os] = await Promise.all([
    prisma.osItemOrcamento.findMany({
      // O material de campo que já está numa fatura viva (ligada ao item) não é cobrado de novo pela OS
      where: { ordemServicoId: osId, ...(!op.aoConcluir && { executado: true }), faturadoEm: { none: { medicao: viva() } } }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
      // O serviço do orçamento de origem (copiado pelo "Gerar OS") leva os dados fiscais até a nota
      include: { orcamentoServico: { select: { servicoId: true } } },
    }),
    prisma.servicoAdicional.findMany({
      where: { ordemServicoId: osId, statusCobranca: "COBRAR", valor: { gt: 0 } },
      // o id desempata dois adicionais do mesmo instante (a ordem não muda de uma leitura para outra)
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    }),
    // Orçamento de ponta a ponta (22/12): o item que veio do orçamento é cobrado pelo preço que o cliente aprovou
    // (desconto de cada grupo e ISS), não pelo preço de lista copiado no "Gerar OS"
    prisma.ordemServico.findUnique({ where: { id: osId }, select: { contrato: { select: SELECT_CT_DO_MATERIAL }, orcamentoOrigem: { select: SELECT_ORC_DA_OS } } }),
  ]);
  return { itens: comPrecoAprovado(semOsDoContrato(executados, os?.contrato), orcamentoDaOs(os)), adicionais };
}

const SELECT_CT_DO_MATERIAL = { materiaisCampo: true, materiaisCampoDesde: true } as const;
/**
 * PJ4.2 (item 17): o material de campo do contrato que escolheu como cobrá-lo tem caminho próprio (fatura do mês ou
 * fatura dos materiais). Nenhum faturamento da OS o leva: nem a consolidação, nem o "Gerar medição" da OS.
 */
const semOsDoContrato = (itens: ItemExecutado[], ct: ContratoDoMaterial | null | undefined) => (ct ? itens.filter((i) => !materialPeloContrato(i, ct)) : itens);

type ItemExecutado = Prisma.OsItemOrcamentoGetPayload<{ include: { orcamentoServico: { select: { servicoId: true } } } }>;
type OrcamentoDeOrigem = Parameters<typeof precosAprovadosNaOs>[1];
/** O orçamento de origem que dá o preço aprovado: só o comum (o de contrato e o de venda faturada não mudam o preço) */
const orcamentoDaOs = (os: { orcamentoOrigem: (NonNullable<OrcamentoDeOrigem> & { tipo: string }) | null } | null): OrcamentoDeOrigem =>
  os?.orcamentoOrigem?.tipo === "COMUM" ? os.orcamentoOrigem : null;

/**
 * Os itens executados pelo preço aprovado no orçamento (precosAprovadosNaOs). O preço de cada item depende dos outros
 * do mesmo grupo (o total aprovado é repartido entre eles): aplicar sempre depois de escolher os itens que vão cobrar.
 */
export function comPrecoAprovado(executados: ItemExecutado[], orc: OrcamentoDeOrigem): ItemExecutado[] {
  const precos = precosAprovadosNaOs(executados, orc);
  return executados.map((it, k) => {
    const p = precos[k];
    return p ? { ...it, valorTotal: new Prisma.Decimal(p.valorTotal), valorUnitario: new Prisma.Decimal(p.valorUnitario) } : it;
  });
}

/**
 * O mesmo de `itensFaturaveisDaOs` para muitas OS de uma vez: 2 consultas por lote de OS no lugar de 2 por OS (o
 * "A faturar" de uma empresa grande tem milhares de OS concluídas no ano). Cada OS recebe os itens e os adicionais na
 * mesma ordem da consulta de uma OS só; a OS sem nada a cobrar vem com as duas listas vazias.
 * `itens` vem pelo preço aprovado e sem o material que o contrato cobra por fora, como em `itensFaturaveisDaOs`.
 */
export async function itensFaturaveisDasOs(osIds: string[]) {
  const saida = new Map<string, Awaited<ReturnType<typeof itensFaturaveisDaOs>>>(osIds.map((id) => [id, { itens: [], adicionais: [] }]));
  const unicos = [...saida.keys()];
  for (let i = 0; i < unicos.length; i += LOTE_OS) {
    const lote = unicos.slice(i, i + LOTE_OS);
    const [itens, adicionais, origens] = await Promise.all([
      prisma.osItemOrcamento.findMany({
        where: { ordemServicoId: { in: lote }, executado: true, faturadoEm: { none: { medicao: viva() } } }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
        include: { orcamentoServico: { select: { servicoId: true } } },
      }),
      prisma.servicoAdicional.findMany({
        where: { ordemServicoId: { in: lote }, statusCobranca: "COBRAR", valor: { gt: 0 } },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      }),
      // Só as OS geradas de orçamento (o resto não muda de preço) e as de contrato que cobra o material de campo por fora
      prisma.ordemServico.findMany({
        where: { id: { in: lote }, OR: [{ orcamentoOrigemId: { not: null } }, { contrato: { is: { materiaisCampo: { not: null } } } }] },
        select: { id: true, contrato: { select: SELECT_CT_DO_MATERIAL }, orcamentoOrigem: { select: SELECT_ORC_DA_OS } },
      }),
    ]);
    for (const it of itens) saida.get(it.ordemServicoId)?.itens.push(it);
    for (const ad of adicionais) saida.get(ad.ordemServicoId)?.adicionais.push(ad);
    for (const o of origens) { const s = saida.get(o.id); if (s) s.itens = comPrecoAprovado(semOsDoContrato(s.itens, o.contrato), orcamentoDaOs(o)); }
  }
  return saida;
}

/** Os itens da OS pelo preço aprovado no orçamento de origem: o total e o executado (os cartões da aba Cobrança da OS) */
export async function itensAprovadosDaOs(db: Db, osId: string): Promise<{ orcado: number; executado: number } | null> {
  const os = await db.ordemServico.findUnique({
    where: { id: osId },
    select: {
      orcamentoOrigem: { select: SELECT_ORC_DA_OS },
      itensOrcamento: { select: { descricao: true, quantidade: true, valorTotal: true, orcamentoServicoId: true, tipo: true, produtoId: true, executado: true } },
    },
  });
  if (!os) return null;
  const orc = os.orcamentoOrigem?.tipo === "COMUM" ? os.orcamentoOrigem : null;
  const precos = precosAprovadosNaOs(os.itensOrcamento, orc);
  let orcado = 0; let executado = 0;
  os.itensOrcamento.forEach((it, k) => {
    const v = precos[k]?.valorTotal ?? Number(it.valorTotal);
    orcado += v; if (it.executado) executado += v;
  });
  return { orcado: Math.round(orcado * 100) / 100, executado: Math.round(executado * 100) / 100 };
}

/** O orçamento de origem como o faturamento da OS lê (lib/faturamento/fatura › precosAprovadosNaOs) */
const SELECT_ORC_DA_OS = {
  tipo: true, descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true, issAliquota: true,
  servicos: { select: { id: true, descricao: true, quantidade: true, valorUnitario: true, valorTotal: true } },
  produtos: { select: { descricao: true, observacao: true, quantidade: true, valorUnitario: true, valorTotal: true, produtoId: true } },
} as const;

/* ───────────────────────── P5 — faturamento parcial ───────────────────────── */

const SELECT_FAT = { ...SELECT_MED, status: true, valorLiquido: true, faturaParcial: true, percentualFaturado: true, criadoEm: true, nfNumero: true } as const;
type MedicaoFat = { id: string; numero: string; tokenPublico: string | null; avulsa: boolean; status: string; valorLiquido: unknown; faturaParcial: boolean; percentualFaturado: unknown; criadoEm: Date; nfNumero: string | null };

/** Só tranca as origens (ordem fixa), sem decidir nada: quem chama lê o saldo na mesma transação */
export async function travarOrigens(tx: Prisma.TransactionClient, o: { osIds?: (string | null | undefined)[]; orcamentoIds?: (string | null | undefined)[] }) {
  const osIds = [...new Set((o.osIds ?? []).filter(Boolean))].sort() as string[];
  const orcIds = [...new Set((o.orcamentoIds ?? []).filter(Boolean))].sort() as string[];
  const origens = osIds.length
    ? (await tx.ordemServico.findMany({ where: { id: { in: osIds } }, select: { orcamentoOrigemId: true } })).map((x) => x.orcamentoOrigemId)
    : [];
  const todosOrc = [...new Set([...orcIds, ...origens.filter(Boolean)])].sort() as string[];
  if (todosOrc.length) await tx.$queryRaw`SELECT id FROM orcamentos WHERE id IN (${Prisma.join(todosOrc)}) ORDER BY id FOR UPDATE`;
  if (osIds.length) await tx.$queryRaw`SELECT id FROM ordens_servico WHERE id IN (${Prisma.join(osIds)}) ORDER BY id FOR UPDATE`;
}

/** De onde veio a fatura: o orçamento, a OS, ou os dois */
export interface OrigemDaFatura { orcamentoId?: string | null; osId?: string | null }

/**
 * Todas as medições VIVAS ligadas à origem (os mesmos três caminhos da trava: item do orçamento, item da OS,
 * relatório MEDICAO_COMPLETA, e o orçamento de origem ↔ OS gerada), sem repetição, da mais antiga à mais nova.
 */
export async function medicoesDaOrigem(db: Db, origem: OrigemDaFatura, ignorar?: string): Promise<MedicaoFat[]> {
  return (await medicoesDasOrigens(db, [origem], ignorar))[0];
}

/** O mesmo, para muitas origens de uma vez (na ordem recebida): poucas consultas, em vez de cinco por venda */
export async function medicoesDasOrigens(db: Db, origens: readonly OrigemDaFatura[], ignorar?: string): Promise<MedicaoFat[][]> {
  const ids = (l: (string | null | undefined)[]) => [...new Set(l.filter((x): x is string => !!x))];
  const [geradas, oss] = await Promise.all([
    emLotesDeIds(ids(origens.map((o) => o.orcamentoId)), (lote) => db.ordemServico.findMany({ where: { orcamentoOrigemId: { in: lote } }, select: { id: true, orcamentoOrigemId: true } })),
    emLotesDeIds(ids(origens.map((o) => o.osId)), (lote) => db.ordemServico.findMany({ where: { id: { in: lote } }, select: { id: true, orcamentoOrigemId: true } })),
  ]);
  const osDoOrcamento = new Map(geradas.map((o) => [o.orcamentoOrigemId!, o.id])), orcamentoDaOs = new Map(oss.map((o) => [o.id, o.orcamentoOrigemId]));
  const alvos = origens.map((o) => ({
    orcs: ids([o.orcamentoId, o.osId && orcamentoDaOs.get(o.osId)]),
    oss: ids([o.orcamentoId && osDoOrcamento.get(o.orcamentoId), o.osId]),
  }));
  const v = viva(ignorar), orcIds = ids(alvos.flatMap((a) => a.orcs)), osIds = ids(alvos.flatMap((a) => a.oss));
  const [porOrc, porOs, porRel] = await Promise.all([
    emLotesDeIds(orcIds, (lote) => db.medicaoItem.findMany({ where: { orcamentoId: { in: lote }, medicao: v }, select: { orcamentoId: true, medicao: { select: SELECT_FAT } } })),
    emLotesDeIds(osIds, (lote) => db.medicaoItem.findMany({ where: { ordemServicoId: { in: lote }, medicao: v }, select: { ordemServicoId: true, medicao: { select: SELECT_FAT } } })),
    emLotesDeIds(osIds, (lote) => db.relatorioOs.findMany({ where: { ordemServicoId: { in: lote }, escopo: "MEDICAO_COMPLETA", medicao: { is: v } }, select: { ordemServicoId: true, medicao: { select: SELECT_FAT } } })),
  ]);
  const doOrc = new Map<string, MedicaoFat[]>(), daOs = new Map<string, MedicaoFat[]>();
  const guardar = (m: Map<string, MedicaoFat[]>, k: string | null, med: unknown) => {
    if (!k || !med) return;
    const l = m.get(k);
    if (l) l.push(med as MedicaoFat); else m.set(k, [med as MedicaoFat]);
  };
  porOrc.forEach((x) => guardar(doOrc, x.orcamentoId, x.medicao));
  [...porOs, ...porRel].forEach((x) => guardar(daOs, x.ordemServicoId, x.medicao));
  return alvos.map((a) => {
    const porId = new Map<string, MedicaoFat>();
    for (const m of [...a.orcs.flatMap((o) => doOrc.get(o) ?? []), ...a.oss.flatMap((o) => daOs.get(o) ?? [])]) porId.set(m.id, m);
    return [...porId.values()].sort((x, y) => x.criadoEm.getTime() - y.criadoEm.getTime() || x.numero.localeCompare(y.numero));
  });
}

export interface FaturamentoDaOrigem {
  total: number; faturado: number; saldo: number;
  /** Só na OS: o valor dos itens pelo preço que o cliente aprovou no orçamento de origem (todos e os executados) */
  itensAprovados?: { orcado: number; executado: number } | null;
  faturas: { id: string; numero: string; status: string; valor: number; parcial: boolean; percentual: number | null; criadoEm: string; nfNumero: string | null }[];
  /** Medição NÃO avulsa viva (medição de contrato / manual) que já cobre a origem: a origem conta como faturada por inteiro */
  outra: MedicaoDaOs | null;
  /** A última fatura avulsa viva (para "já faturado → abrir") */
  ultima: MedicaoDaOs | null;
}

/**
 * O faturamento da origem: `total` é o valor da fatura cheia hoje; `faturado` = soma do líquido das faturas avulsas
 * vivas ligadas; `saldo` = o que ainda dá para faturar. Cobrem a origem INTEIRA (saldo zero, seja qual for a soma):
 * uma medição de contrato/manual viva, ou uma fatura avulsa CHEIA ("Faturar" sem parte antes — ex.: a OS gerada
 * faturou só os itens executados; o orçamento não fatura o resto por fora, como sempre foi).
 */
export async function faturamentoDaOrigem(db: Db, origem: { orcamentoId?: string | null; osId?: string | null }, total: number, ignorar?: string, lidas?: MedicaoFat[]): Promise<FaturamentoDaOrigem> {
  // `lidas`: as medições da origem que quem chama já leu (junto com as outras conferências dele)
  const medicoes = lidas ?? await medicoesDaOrigem(db, origem, ignorar);
  const outra = medicoes.find((m) => !m.avulsa) ?? null;
  const avulsas = medicoes.filter((m) => m.avulsa);
  const somaAvulsas = Math.round(avulsas.reduce((s, m) => s + Number(m.valorLiquido), 0) * 100) / 100;
  const cheia = avulsas.some((m) => !m.faturaParcial);
  const faturado = outra || cheia ? Math.max(Number(total), somaAvulsas) : somaAvulsas;
  const saldo = Math.round(Math.max(0, Number(total) - faturado) * 100) / 100;
  const resumo = (m: MedicaoFat): MedicaoDaOs => ({ id: m.id, numero: m.numero, tokenPublico: m.tokenPublico, avulsa: m.avulsa });
  const itensAprovados = origem.osId && !origem.orcamentoId ? await itensAprovadosDaOs(db, origem.osId) : null;
  return {
    itensAprovados,
    total: Math.round(Number(total) * 100) / 100, faturado, saldo, outra: outra ? resumo(outra) : null,
    ultima: avulsas.length ? resumo(avulsas[avulsas.length - 1]) : null,
    faturas: avulsas.map((m) => ({
      id: m.id, numero: m.numero, status: m.status, valor: Number(m.valorLiquido), parcial: m.faturaParcial,
      percentual: m.percentualFaturado == null ? null : Number(m.percentualFaturado), criadoEm: m.criadoEm.toISOString(), nfNumero: m.nfNumero,
    })),
  };
}
