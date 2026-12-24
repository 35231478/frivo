/**
 * COM-1.2 — COMISSÃO SOBRE CONTRATO no servidor: gerar (quando o contrato é fechado ou, se a empresa quiser, renovado),
 * sincronizar (liberar e estornar pelo que entrou de cada mensalidade) e trocar o vendedor do contrato. Por empresa.
 *
 * Como a COM-1, a liberação é RECALCULADA a partir do estado real (o que entrou de cada mensalidade, o status do
 * contrato) sempre que alguém olha — o fechamento do mês e o extrato —, criando só a diferença.
 */
import { valoresVigentes } from "@/lib/contratos/valor-parcela-server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emLotesDeIds } from "@/lib/lotes-ids";
import { cobrancasDosContratos } from "@/lib/faturamento/medicao-contrato-server";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { descricaoDaRegra, entradasDaFatura, liberacaoPorMes, movimentoNecessario, round2, type EntradaDaVenda, type RegraComissao } from "./regras";
import {
  ITEM_FIXO, MOTIVO_ESTORNO_MENSALIDADE, MOTIVO_MENSALIDADE, MOTIVO_TROCA_CONTRATO, alvoDaParte, chaveDoContrato, competencia, competenciaDe,
  competenciasDaJanela, descricaoDaParte, ehFechamento, ehRenovacao, inicioDoCiclo, lerCompetencia, mensalidadeCoberta, mesesDaRegra, naJanela,
  regraDoContrato, valorDaMensalidade, type BaseContrato,
} from "./contrato";
import { PAPEL_SUBSTITUIDO, colaboradorDoUsuario, msgComissaoPaga, recebidoDasMedicoes, regrasAtivas, MSG_VENDEDOR_INVALIDO } from "./servidor";

type Db = Prisma.TransactionClient | typeof prisma;
type Tx = Prisma.TransactionClient;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const valendo = { papel: { not: PAPEL_SUBSTITUIDO } } as const;

const travarEmpresa = (tx: Tx, empresaId: string) => tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${`comissoes:${empresaId}`}))`;

/* ───────── a mensalidade: quanto vale e quanto já entrou ───────── */

export interface Mensalidade {
  /** O valor da mensalidade (a parte do contrato na fatura dela; sem fatura, o da previsão ou o valor mensal) */
  valor: number;
  /** O que já entrou dela (recebimentos não estornados, na proporção do que é do contrato na fatura) */
  recebido: number;
  /** A data da última entrada */
  ultimaData: Date | null;
  /** Cada entrada, com a data: a comissão vai para o mês em que cada parte entrou */
  entradas: EntradaDaVenda[];
  /** Existe cobrança (fatura viva ou previsão) desta mensalidade */
  cobrada: boolean;
}

const SELECT_ENTRADAS = {
  id: true, valor: true, status: true, dataRecebimento: true, recebimentos: { where: { estornadoEm: null }, select: { valor: true, data: true } },
} as const;

/**
 * A mensalidade do contrato na competência: a fatura (medição) viva que a cobra e, nela, a parte do contrato (o valor
 * da previsão sobre o total da fatura: a fatura única do cliente e os adicionais consolidados não contam); o que entrou
 * dela. Fatura cancelada some (a mensalidade volta a zero: estorna). Sem fatura, a previsão recebida direto também vale.
 */
export async function mensalidadeDoContrato(db: Db, empresaId: string, contrato: ContratoDaMensalidade, comp: string): Promise<Mensalidade> {
  return (await mensalidadesDosContratos(db, empresaId, [{ contrato, comp }]))(contrato.id, comp);
}

type ContratoDaMensalidade = { id: string; valorMensal: unknown };

/** O mesmo, para muitas mensalidades de uma vez: com 300 contratos de cinco anos, uma por uma eram milhares de consultas */
async function mensalidadesDosContratos(db: Db, empresaId: string, pares: readonly { contrato: ContratoDaMensalidade; comp: string }[]): Promise<(contratoId: string, comp: string) => Mensalidade> {
  const contratos = [...new Map(pares.map((p) => [p.contrato.id, p.contrato])).values()], ids = contratos.map((c) => c.id);
  const anos = [...new Set(pares.map((p) => lerCompetencia(p.comp).ano))];
  const [cobrancaDe, previsoes, valorVigente] = await Promise.all([
    cobrancasDosContratos(db, ids),
    emLotesDeIds(ids, (lote) => db.contaReceber.findMany({
      where: { empresaId, contratoId: { in: lote }, refAno: { in: anos }, refMes: { not: null } },
      select: { ...SELECT_ENTRADAS, contratoId: true, refAno: true, refMes: true, medicaoId: true, excluidaEm: true, parcelas: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: SELECT_ENTRADAS } },
    })),
    valoresVigentes(db, contratos),
  ]);
  const previsaoDe = new Map<string, (typeof previsoes)[number]>();
  for (const p of previsoes) { const k = `${p.contratoId}|${p.refAno}|${p.refMes}`; if (!previsaoDe.has(k)) previsaoDe.set(k, p); }
  const itens = pares.map(({ contrato, comp }) => {
    const { ano, mes } = lerCompetencia(comp), previsao = previsaoDe.get(`${contrato.id}|${ano}|${mes}`);
    return { chave: `${contrato.id}|${comp}`, medicaoId: cobrancaDe(contrato.id, ano, mes), previsao, doContrato: previsao ? num(previsao.valor) : valorVigente(contrato.id, ano, mes) };
  });
  // Sem fatura viva: a previsão recebida direto (sem medição) vale; cancelada/excluída, nada
  const direta = (i: (typeof itens)[number]) => (!i.medicaoId && i.previsao && !i.previsao.medicaoId && !i.previsao.excluidaEm && i.previsao.status !== "CANCELADO" ? i.previsao : null);
  const medIds = [...new Set(itens.flatMap((i) => i.medicaoId ?? []))];
  const [meds, { porMed, brutas }, renegociado] = await Promise.all([
    emLotesDeIds(medIds, (lote) => db.medicao.findMany({ where: { id: { in: lote }, empresaId }, select: { id: true, valorTotal: true, valorLiquido: true } })),
    recebidoDasMedicoes(db, empresaId, medIds),
    recebidoPelaRenegociacao(db, empresaId, itens.flatMap((i) => { const p = direta(i); return p ? [p, ...p.parcelas] : []; })),
  ]);
  const medPorId = new Map(meds.map((m) => [m.id, m]));
  const calcular = (i: (typeof itens)[number]): Mensalidade => {
    if (i.medicaoId) {
      const med = medPorId.get(i.medicaoId);
      if (!med) return { valor: i.doContrato, recebido: 0, ultimaData: null, entradas: [], cobrada: false };
      const total = num(med.valorTotal);
      const parte = total > 0 && i.doContrato > 0 ? Math.min(1, i.doContrato / total) : 1;
      const r = porMed.get(med.id) ?? { aCobrar: 0, recebido: 0 };
      const f = { daVenda: round2(num(med.valorLiquido) * parte), aCobrar: round2(r.aCobrar), recebido: round2(r.recebido) };
      const entradas = entradasDaFatura(f, brutas.get(med.id) ?? []);
      return { valor: f.daVenda, recebido: round2(entradas.reduce((s, e) => s + e.valor, 0)), ultimaData: entradas[entradas.length - 1]?.data ?? null, entradas, cobrada: true };
    }
    const previsao = direta(i);
    if (!previsao) return { valor: i.doContrato, recebido: 0, ultimaData: null, entradas: [], cobrada: false };
    // Caçada 29ª volta: parcelada, o dinheiro entra nas parcelas; renegociada, na conta nova
    const entradas = [previsao, ...previsao.parcelas].flatMap((c) => [
      ...c.recebimentos.map((x) => ({ data: x.data, valor: num(x.valor) })),
      ...(c.status === "RECEBIDO" && !c.recebimentos.length && c.dataRecebimento ? [{ data: c.dataRecebimento, valor: num(c.valor) }] : []),
      ...(renegociado.get(c.id)?.entradas ?? []),
    ]);
    entradas.sort((x, y) => x.data.getTime() - y.data.getTime());
    const recebido = Math.min(num(previsao.valor), entradas.reduce((s, e) => s + e.valor, 0));
    return { valor: num(previsao.valor), recebido: round2(recebido), ultimaData: entradas[entradas.length - 1]?.data ?? null, entradas, cobrada: true };
  };
  const prontas = new Map(itens.map((i) => [i.chave, calcular(i)]));
  return (contratoId, comp) => prontas.get(`${contratoId}|${comp}`)!;
}

/** As competências que cada contrato já cobra (previsões e faturas mensais) — a janela "enquanto ativo" cresce por elas */
async function competenciasCobradas(db: Db, empresaId: string, contratoIds: readonly string[]): Promise<(contratoId: string) => string[]> {
  const [prev, meds] = await Promise.all([
    emLotesDeIds(contratoIds, (lote) => db.contaReceber.findMany({ where: { empresaId, contratoId: { in: lote }, refAno: { not: null }, refMes: { not: null }, status: { not: "CANCELADO" }, excluidaEm: null }, select: { contratoId: true, refAno: true, refMes: true } })),
    emLotesDeIds(contratoIds, (lote) => db.medicao.findMany({ where: { empresaId, contratoId: { in: lote }, tipo: { in: ["MENSAL_FIXO", "FATURA_UNICA"] }, status: { not: "CANCELADA" }, ano: { not: null }, mes: { not: null } }, select: { contratoId: true, ano: true, mes: true } })),
  ]);
  const de = new Map<string, Set<string>>(contratoIds.map((id) => [id, new Set()]));
  prev.forEach((p) => de.get(p.contratoId!)!.add(competencia(p.refAno!, p.refMes!)));
  meds.forEach((m) => de.get(m.contratoId!)!.add(competencia(m.ano!, m.mes!)));
  return (id) => [...(de.get(id) ?? [])].sort();
}

/** O mês em que cada contrato saiu de ATIVO pela última vez (null = está ativo; sem histórico, o mês da última mudança) */
async function paradosDesde(db: Db, contratos: readonly { id: string; status: string; atualizadoEm: Date }[]): Promise<Map<string, string | null>> {
  // sem-empresa: os contratos vêm de quem chama, lidos com a empresa
  const saidas = await emLotesDeIds(contratos.filter((c) => c.status !== "ATIVO").map((c) => c.id), (lote) => db.contratoHistoricoStatus.findMany({
    where: { contratoId: { in: lote }, statusAnterior: "ATIVO", statusNovo: { not: "ATIVO" } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { contratoId: true, createdAt: true },
  }));
  const ultima = new Map<string, Date>();
  for (const s of saidas) if (!ultima.has(s.contratoId)) ultima.set(s.contratoId, s.createdAt);
  return new Map(contratos.map((c) => [c.id, c.status === "ATIVO" ? null : competenciaDe(ultima.get(c.id) ?? c.atualizadoEm)]));
}

/* ───────── gerar ───────── */

const SELECT_CONTRATO = {
  id: true, status: true, tipo: true, vendedorId: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, valorMensal: true, atualizadoEm: true,
} as const;

/**
 * GERA as comissões do contrato para o vendedor dele, no ciclo que começa agora (fechamento) ou na renovação: uma por
 * mensalidade da janela ("% das mensalidades recebidas"; na janela "enquanto ativo", as que o contrato já cobra) e uma
 * do "valor fixo no fechamento". Congela a regra (taxa, janela, descrição). Idempotente pela chave (contrato × ciclo ×
 * parte × pessoa). Sem vendedor (contrato de antes da COM-1.2), sem regra de contrato ou fora de ATIVO, não gera nada.
 */
export async function gerarComissoesDoContrato(
  empresaId: string, contratoId: string,
  /** `manterParado` (troca de vendedor): gera mesmo com o contrato fora de ATIVO — o que entrou antes de ele parar continua devido */
  o: { renovacao?: boolean; agora?: Date; tx?: Tx; cicloInicio?: string; manterParado?: boolean } = {},
): Promise<number> {
  const agora = o.agora ?? new Date();
  const db: Db = o.tx ?? prisma;
  const c = await db.contrato.findFirst({ where: { id: contratoId, empresaId }, select: SELECT_CONTRATO });
  if (!c || (c.status !== "ATIVO" && !o.manterParado) || !c.vendedorId) return 0;
  const regras = (await regrasAtivas(empresaId, db)).filter((r) => r.sobreTipo === "CONTRATOS");
  if (!regras.length) return 0;
  const pessoa = await colaboradorDoUsuario(empresaId, c.vendedorId, db);
  if (!pessoa) return 0;
  const benef = { usuarioId: pessoa.usuarioId, cargoId: pessoa.cargoId };
  const perc = regraDoContrato(regras, benef, c.tipo, "PERC_MENSALIDADE");
  const fixo = regraDoContrato(regras, benef, c.tipo, "FIXO_CONTRATO");
  if (!perc && !fixo) return 0;
  const cicloInicio = o.cicloInicio ?? inicioDoCiclo({ renovacao: !!o.renovacao, dataInicio: c.dataInicio, agora });
  const nomes = await nomesDasRegras(db, empresaId, [perc, fixo]);

  const linhas: Prisma.ComissaoCreateManyInput[] = [];
  let passarAoCicloNovo: string[] = [];
  const base = (r: RegraComissao) => ({
    empresaId, contratoId: c.id, cicloInicio, usuarioId: pessoa.usuarioId, beneficiarioNome: pessoa.nome, papel: "VENDEDOR", quantidade: 1,
    regraId: r.id, regraDescricao: descricaoDaRegra(r, nomes(r)), base: r.base, taxa: r.valor, quando: "RECEBIMENTO", liquidaImpostos: false, criadoEm: agora,
  });
  if (perc) {
    const meses = mesesDaRegra(perc);
    const janela = competenciasDaJanela({ cicloInicio, meses, passo: passoCobranca(c), ultimaVigente: c.dataFim ? competenciaDe(c.dataFim) : null })
      ?? (await competenciasCobradas(db, empresaId, [c.id]))(c.id).filter((x) => naJanela(x, cicloInicio, 0));
    // PJ4: cada mensalidade é comissionada UMA vez por pessoa. A de outro ciclo (a janela "enquanto ativo" de antes da
    // renovação) que já liberou algo continua dona dela; a que ainda é só prevista passa para o ciclo novo (a antiga
    // fica "substituída", no histórico — nada se apaga)
    const outras = await db.comissao.findMany({
      where: { empresaId, contratoId: c.id, usuarioId: pessoa.usuarioId, base: "PERC_MENSALIDADE", papel: { not: PAPEL_SUBSTITUIDO }, cicloInicio: { not: cicloInicio }, competencia: { in: janela } },
      select: { id: true, competencia: true, _count: { select: { lancamentos: true } } },
    });
    const jaTem = new Set(outras.filter((x) => x._count.lancamentos > 0).map((x) => x.competencia));
    passarAoCicloNovo = outras.filter((x) => !x._count.lancamentos).map((x) => x.id);
    const faltam = janela.filter((x) => !jaTem.has(x));
    const mensalidade = await mensalidadesDosContratos(db, empresaId, faltam.map((comp) => ({ contrato: c, comp })));
    for (const comp of faltam) {
      const m = mensalidade(c.id, comp);
      linhas.push({
        ...base(perc), meses, competencia: comp, chave: chaveDoContrato(c.id, cicloInicio, comp, pessoa.usuarioId),
        itemTipo: "MENSALIDADE", itemId: comp, descricao: descricaoDaParte(comp), baseValor: m.valor, valor: valorDaMensalidade(perc.valor, m.valor),
      });
    }
  }
  if (fixo) {
    linhas.push({
      ...base(fixo), meses: null, competencia: cicloInicio, chave: chaveDoContrato(c.id, cicloInicio, ITEM_FIXO, pessoa.usuarioId),
      itemTipo: "FIXO", itemId: ITEM_FIXO, descricao: descricaoDaParte(ITEM_FIXO, !!o.renovacao), baseValor: 0, valor: round2(fixo.valor),
    });
  }
  if (!linhas.length) return 0;
  const gravar = async (tx: Tx) => {
    await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${`comissao-ct:${contratoId}`}))`;
    if (passarAoCicloNovo.length) await tx.comissao.updateMany({ where: { id: { in: passarAoCicloNovo }, lancamentos: { none: {} } }, data: { papel: PAPEL_SUBSTITUIDO, chave: null } });
    return (await tx.comissao.createMany({ data: linhas, skipDuplicates: true })).count;
  };
  if (o.tx) {
    const n = await gravar(o.tx);
    if (n) await sincronizarContratosNaTransacao(o.tx, empresaId, { contratoIds: [contratoId] }, agora);
    return n;
  }
  const n = await prisma.$transaction(gravar);
  if (n) await sincronizarContratos(empresaId, { contratoIds: [contratoId] }, agora);
  return n;
}

/** Os nomes (pessoa, cargo) de cada regra, para a descrição congelada */
async function nomesDasRegras(db: Db, empresaId: string, regras: (RegraComissao | null)[]) {
  const rs = regras.filter(Boolean) as RegraComissao[];
  const [us, cs] = await Promise.all([
    db.usuario.findMany({ where: { empresaId, id: { in: rs.map((r) => r.usuarioId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
    db.cargo.findMany({ where: { empresaId, id: { in: rs.map((r) => r.cargoId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
  ]);
  return (r: RegraComissao) => ({ pessoa: us.find((u) => u.id === r.usuarioId)?.nome ?? null, cargo: cs.find((x) => x.id === r.cargoId)?.nome ?? null });
}

/* ───────── sincronizar: liberar e estornar ───────── */

export async function sincronizarContratos(empresaId: string, filtro: { contratoIds?: string[]; usuarioId?: string } = {}, agora: Date = new Date()): Promise<number> {
  return prisma.$transaction((tx) => sincronizarContratosNaTransacao(tx, empresaId, filtro, agora), { timeout: 60_000 });
}

/**
 * Leva cada comissão de contrato ao ALVO: a taxa sobre o que entrou da mensalidade (o fixo, a fração da 1ª mensalidade
 * do ciclo), só nas mensalidades que ainda contam (contrato parado não gera mais nada; estornar, estorna). Na janela
 * "enquanto ativo", as mensalidades novas que o contrato passou a cobrar ganham a sua comissão. Enquanto nada foi
 * liberado, o valor previsto acompanha a mensalidade (reajuste) e zera se o contrato parou antes dela.
 */
export async function sincronizarContratosNaTransacao(tx: Tx, empresaId: string, filtro: { contratoIds?: string[]; usuarioId?: string }, agora: Date): Promise<number> {
  await travarEmpresa(tx, empresaId);
  const where = { empresaId, contratoId: filtro.contratoIds ? { in: filtro.contratoIds } : { not: null }, ...(filtro.usuarioId ? { usuarioId: filtro.usuarioId } : {}) };
  const select = {
    id: true, contratoId: true, usuarioId: true, beneficiarioNome: true, papel: true, base: true, taxa: true, valor: true, competencia: true, cicloInicio: true, meses: true,
    regraId: true, regraDescricao: true, criadoEm: true, lancamentos: { select: { valor: true } },
  } as const;
  let comissoes = await tx.comissao.findMany({ where, select });
  if (!comissoes.length) return 0;
  const contratos = await tx.contrato.findMany({ where: { id: { in: [...new Set(comissoes.map((c) => c.contratoId!))] }, empresaId }, select: SELECT_CONTRATO });

  // A janela "enquanto ativo" cresce com as mensalidades que o contrato passa a cobrar (só com o contrato ativo)
  const novas: Prisma.ComissaoCreateManyInput[] = [];
  // PJ4.2b (decisão 5): a regra "enquanto ativo" DESATIVADA (ou apagada) não cria a comissão das mensalidades que o
  // contrato passar a cobrar; as já criadas seguem como estão (previstas, liberadas ou pagas)
  const regraIds = [...new Set(comissoes.filter((c) => c.base === "PERC_MENSALIDADE" && c.meses === 0 && c.regraId).map((c) => c.regraId!))];
  const regrasVivas = new Set(regraIds.length ? (await tx.comissaoRegra.findMany({ where: { empresaId, id: { in: regraIds }, ativo: true }, select: { id: true } })).map((r) => r.id) : []);
  const cobradasDe = await competenciasCobradas(tx, empresaId, contratos.map((c) => c.id));
  const doContrato = (lista: typeof comissoes) => {
    const m = new Map<string, typeof comissoes>(contratos.map((c) => [c.id, []]));
    for (const c of lista) m.get(c.contratoId!)?.push(c);
    return m;
  };
  let porContrato = doContrato(comissoes);
  /** As que vão nascer: o contrato, o modelo (a comissão do mesmo ciclo) e o mês */
  const nascem: { ct: (typeof contratos)[number]; modelo: (typeof comissoes)[number]; comp: string }[] = [];
  for (const ct of contratos) {
    if (ct.status !== "ATIVO") continue;
    const minhas = porContrato.get(ct.id)!;
    const abertas = minhas.filter((c) => c.base === "PERC_MENSALIDADE" && c.meses === 0 && c.papel !== PAPEL_SUBSTITUIDO && !!c.regraId && regrasVivas.has(c.regraId));
    if (!abertas.length) continue;
    const cobradas = cobradasDe(ct.id);
    const porCiclo = new Map<string, typeof abertas>();
    abertas.forEach((c) => porCiclo.set(`${c.cicloInicio}|${c.usuarioId}`, [...(porCiclo.get(`${c.cicloInicio}|${c.usuarioId}`) ?? []), c]));
    // PJ4: a janela aberta de um ciclo fecha onde começa o ciclo seguinte da mesma pessoa (a renovação abre outro)
    const ciclosDe = (usuarioId: string | null) => [...new Set(minhas.filter((c) => c.usuarioId === usuarioId && c.base === "PERC_MENSALIDADE" && c.papel !== PAPEL_SUBSTITUIDO).map((c) => c.cicloInicio!))].sort();
    for (const grupo of porCiclo.values()) {
      const modelo = grupo[0];
      const tem = new Set(grupo.map((c) => c.competencia));
      const proximo = ciclosDe(modelo.usuarioId).find((x) => x > modelo.cicloInicio!);
      for (const comp of cobradas.filter((x) => naJanela(x, modelo.cicloInicio!, 0) && !tem.has(x) && (!proximo || x < proximo))) nascem.push({ ct, modelo, comp });
    }
  }
  const mensalidadeNova = await mensalidadesDosContratos(tx, empresaId, nascem.map(({ ct, comp }) => ({ contrato: ct, comp })));
  for (const { ct, modelo, comp } of nascem) {
    const m = mensalidadeNova(ct.id, comp);
    novas.push({
      empresaId, contratoId: ct.id, competencia: comp, cicloInicio: modelo.cicloInicio, meses: 0, usuarioId: modelo.usuarioId, beneficiarioNome: modelo.beneficiarioNome,
      papel: "VENDEDOR", itemTipo: "MENSALIDADE", itemId: comp, descricao: descricaoDaParte(comp), quantidade: 1, regraId: modelo.regraId, regraDescricao: modelo.regraDescricao,
      base: "PERC_MENSALIDADE", baseValor: m.valor, taxa: modelo.taxa, valor: valorDaMensalidade(num(modelo.taxa), m.valor), quando: "RECEBIMENTO", liquidaImpostos: false,
      chave: chaveDoContrato(ct.id, modelo.cicloInicio!, comp, modelo.usuarioId!), criadoEm: agora,
    });
  }
  if (novas.length) {
    // sem-empresa: cada linha leva o empresaId
    await tx.comissao.createMany({ data: novas, skipDuplicates: true });
    comissoes = await tx.comissao.findMany({ where, select });
    porContrato = doContrato(comissoes);
  }

  const lancamentos: Prisma.ComissaoLancamentoCreateManyInput[] = [];
  const parados = await paradosDesde(tx, contratos);
  // O fixo segue a 1ª mensalidade cobrada do ciclo (sem nenhuma ainda, a do 1º mês)
  const mesDa = (c: (typeof comissoes)[number], cobradas: string[]) => (c.base === "FIXO_CONTRATO" ? (cobradas.find((x) => x >= c.cicloInicio!) ?? c.cicloInicio!) : c.competencia!);
  const partes = contratos.map((ct) => { const cobradas = cobradasDe(ct.id); return { ct, cs: porContrato.get(ct.id)!.map((c) => ({ c, comp: mesDa(c, cobradas) })) }; });
  const mensalidade = await mensalidadesDosContratos(tx, empresaId, partes.flatMap(({ ct, cs }) => cs.map(({ comp }) => ({ contrato: ct, comp }))));
  for (const { ct, cs } of partes) {
    const estado = { ativo: ct.status === "ATIVO", paradoDesde: parados.get(ct.id)! };
    for (const { c, comp } of cs) {
      const base = c.base as BaseContrato;
      const m = mensalidade(ct.id, comp);
      const coberta = mensalidadeCoberta(comp, estado);
      const ja = round2(c.lancamentos.reduce((s, l) => s + num(l.valor), 0));
      const substituida = c.papel === PAPEL_SUBSTITUIDO;
      // Nada liberado ainda: o previsto acompanha a mensalidade (reajuste) e zera se o contrato parou antes dela
      let valor = num(c.valor);
      if (!substituida && !c.lancamentos.length && base === "PERC_MENSALIDADE") {
        const previsto = coberta ? valorDaMensalidade(num(c.taxa), m.valor) : 0;
        valor = previsto;
        if (Math.abs(previsto - num(c.valor)) >= 0.01) await tx.comissao.update({ where: { id: c.id }, data: { valor: previsto, baseValor: m.valor } });
      }
      const alvo = substituida ? 0 : alvoDaParte({ base, taxa: num(c.taxa), valor, recebido: m.recebido, mensalidade: m.valor, coberta, jaLiberado: ja });
      const mov = movimentoNecessario(alvo, ja);
      if (!mov) continue;
      // Como na venda (PJ4): cada parte da liberação no mês em que o dinheiro entrou
      if (mov.tipo === "LIBERACAO") {
        for (const p of liberacaoPorMes({ valorComissao: valor, totalVenda: m.valor, jaLiberado: ja, valor: mov.valor, entradas: m.entradas, reserva: m.ultimaData ?? agora }))
          lancamentos.push({ empresaId, comissaoId: c.id, usuarioId: c.usuarioId, tipo: mov.tipo, valor: p.valor, data: p.data, motivo: MOTIVO_MENSALIDADE });
        continue;
      }
      lancamentos.push({
        empresaId, comissaoId: c.id, usuarioId: c.usuarioId, tipo: mov.tipo, valor: mov.valor, data: agora,
        motivo: substituida ? MOTIVO_TROCA_CONTRATO : MOTIVO_ESTORNO_MENSALIDADE,
      });
    }
  }
  // sem-empresa: cada linha leva o empresaId
  if (lancamentos.length) await tx.comissaoLancamento.createMany({ data: lancamentos });
  return lancamentos.length + novas.length;
}

/* ───────── os gatilhos: criar, mudar o status ───────── */

/**
 * Chamado depois de o contrato ser criado ou de o status mudar: FECHAMENTO (criado ativo, proposta convertida ou saiu
 * de "Aguardando assinatura") gera; RENOVAÇÃO (voltou de "Em renovação"/"Vencido") gera só com "Renovação também gera";
 * qualquer outra mudança só recalcula (parar/reativar). Nunca derruba o contrato: se falhar, fica no log.
 */
export async function comissoesDoContratoNoStatus(empresaId: string, contratoId: string, anterior: string | null, novo: string, agora: Date = new Date()): Promise<void> {
  try {
    // Criado agora (qualquer status: a geração só aceita o contrato ATIVO) ou saiu de "Aguardando assinatura"
    // PJ4: o contrato que volta de "Aguardando assinatura" depois de já ter comissão não é um fechamento novo
    // (não gera de novo o fixo nem outro ciclo de mensalidades)
    if (anterior === null || (ehFechamento(anterior, novo) && !(await prisma.comissao.count({ where: { empresaId, contratoId } })))) {
      await gerarComissoesDoContrato(empresaId, contratoId, { agora });
      return;
    }
    if (ehRenovacao(anterior, novo)) {
      const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoRenovacaoGera: true } });
      if (cfg?.comissaoRenovacaoGera) await gerarComissoesDoContrato(empresaId, contratoId, { renovacao: true, agora });
    }
    if (await prisma.comissao.count({ where: { empresaId, contratoId } })) await sincronizarContratos(empresaId, { contratoIds: [contratoId] }, agora);
  } catch (e) {
    console.error("[comissoes] falha na comissão do contrato", contratoId, e);
  }
}

/* ───────── trocar o vendedor do contrato ───────── */

export const MSG_MESMO_VENDEDOR_CONTRATO = "Este já é o vendedor do contrato.";

/**
 * TROCA o vendedor do contrato (só quem tem "Trocar vendedor": a rota confere), com o motivo no histórico do contrato.
 * Como no orçamento (COM-1.1), na MESMA TRANSAÇÃO: o que foi liberado para o antigo é ESTORNADO, a comissão dele fica
 * "substituída" (histórico) e o novo ganha a dele nos mesmos ciclos (regras de hoje). Algo já pago (fechamento
 * FECHADO) recusa a troca. Contrato de antes da COM-1.2 só troca o vendedor.
 */
export async function trocarVendedorDoContrato(o: { empresaId: string; contratoId: string; vendedorId: string; motivo: string; quem: { id: string; nome: string } }):
  Promise<{ ok: true; vendedor: { id: string; nome: string } } | { ok: false; status: number; erro: string }> {
  const ct = await prisma.contrato.findFirst({ where: { id: o.contratoId, empresaId: o.empresaId }, select: { id: true, status: true, criadoEm: true, vendedorId: true, vendedor: { select: { nome: true } } } });
  if (!ct) return { ok: false, status: 404, erro: "Contrato não encontrado. Atualize a página." };
  const novo = await prisma.usuario.findFirst({ where: { id: o.vendedorId, empresaId: o.empresaId, ativo: true }, select: { id: true, nome: true } });
  if (!novo) return { ok: false, status: 400, erro: MSG_VENDEDOR_INVALIDO };
  if (ct.vendedorId === novo.id) return { ok: false, status: 400, erro: MSG_MESMO_VENDEDOR_CONTRATO };
  const recusa = await prisma.$transaction(async (tx) => {
    await travarEmpresa(tx, o.empresaId);
    const pago = await tx.comissaoLancamento.findFirst({
      where: { empresaId: o.empresaId, comissao: { contratoId: ct.id, ...valendo }, fechamento: { situacao: "FECHADO" } },
      select: { fechamento: { select: { competencia: true } } },
    });
    if (pago?.fechamento) return msgComissaoPaga(pago.fechamento.competencia).replace("desta venda", "deste contrato");
    await tx.contrato.update({ where: { id: ct.id }, data: { vendedorId: novo.id } });
    // A trilha: o histórico do contrato (mesmo status antes e depois — a tela mostra como "Vendedor trocado")
    await tx.contratoHistoricoStatus.create({
      data: {
        empresaId: o.empresaId, contratoId: ct.id, statusAnterior: ct.status, statusNovo: ct.status, usuarioId: o.quem.id,
        motivo: `Vendedor: ${ct.vendedor?.nome ?? "sem vendedor"} → ${novo.nome}. Motivo: ${o.motivo.trim()}`.slice(0, 500),
      },
    });
    const antigas = await tx.comissao.findMany({ where: { empresaId: o.empresaId, contratoId: ct.id, ...valendo }, select: { id: true, usuarioId: true, cicloInicio: true, lancamentos: { select: { valor: true } } } });
    const agora = new Date();
    if (!antigas.length) {
      // O vendedor de antes não tinha regra: o novo ganha a dele, no ciclo do fechamento. O contrato sem vendedor ou de
      // antes da primeira regra de contrato continua sem (nada retroativo)
      const regra = await tx.comissaoRegra.findFirst({ where: { empresaId: o.empresaId, sobreTipo: "CONTRATOS" }, orderBy: { criadoEm: "asc" }, select: { criadoEm: true } });
      if (ct.vendedorId && regra && regra.criadoEm <= ct.criadoEm) await gerarComissoesDoContrato(o.empresaId, ct.id, { tx, agora });
      return null;
    }
    const comMovimento = antigas.filter((c) => c.lancamentos.length);
    await tx.comissao.deleteMany({ where: { id: { in: antigas.filter((c) => !c.lancamentos.length).map((c) => c.id) } } });
    const estornos = comMovimento
      .map((c) => ({ c, saldo: round2(c.lancamentos.reduce((s, l) => s + num(l.valor), 0)) }))
      .filter((x) => Math.abs(x.saldo) >= 0.01)
      .map((x) => ({ empresaId: o.empresaId, comissaoId: x.c.id, usuarioId: x.c.usuarioId, tipo: x.saldo > 0 ? "ESTORNO" : "LIBERACAO", valor: -x.saldo, data: agora, motivo: MOTIVO_TROCA_CONTRATO }));
    if (estornos.length) await tx.comissaoLancamento.createMany({ data: estornos });
    // A chave guarda a pessoa: a substituída sai da chave (null), para o novo poder ter a dele no mesmo ciclo
    if (comMovimento.length) await tx.comissao.updateMany({ where: { id: { in: comMovimento.map((c) => c.id) } }, data: { papel: PAPEL_SUBSTITUIDO, chave: null } });
    // O novo ganha a dele nos mesmos ciclos (contrato parado também: o que entrou antes de parar continua devido)
    for (const ciclo of [...new Set(antigas.map((c) => c.cicloInicio).filter(Boolean) as string[])]) {
      await gerarComissoesDoContrato(o.empresaId, ct.id, { tx, agora, cicloInicio: ciclo, manterParado: true });
    }
    return null;
  }, { timeout: 60_000 });
  if (recusa) return { ok: false, status: 409, erro: recusa };
  return { ok: true, vendedor: novo };
}
