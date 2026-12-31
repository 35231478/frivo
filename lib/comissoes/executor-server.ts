/**
 * COM-2 — a comissão do EXECUTOR no servidor: gerar (pela OS), sincronizar (liberar/estornar), revisar retorno.
 *
 * Como na COM-1, nada é empurrado pela operação: a conta é REFEITA a partir do estado real da OS sempre que alguém
 * olha (o extrato do técnico, o fechamento do mês, o app). Refazer é idempotente:
 *  - a comissão de cada unidade (equipamento atendido × linha × pessoa) nasce quando a unidade PASSA na trava de
 *    qualidade (equipamento feito + relatório completo) e fica congelada (regra, parte, valor, quando);
 *  - a que deixou de passar e nada liberou some; a que já tinha algo liberado leva estorno;
 *  - o lançamento é só a diferença até o alvo do gatilho (e a empresa fica travada durante a conta);
 *  - retorno no mesmo equipamento abre uma revisão (uma por comissão × OS do retorno).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { relatoriosDasAtividades } from "@/lib/desempenho/medicao-server";
import { descricaoDaRegra, fracaoRecebida, liberacaoPorMes, mesmaCategoria, movimentoNecessario, regraVencedora, round2, type QuandoExecutor, type RegraComissao } from "./regras";
import {
  MOTIVO_EXECUTOR, alvoDoExecutor, chaveDoExecutor, comissoesDaUnidade, ehOrigemDoRetorno, motivoDoEstornoExecutor, piorRevisao, unidadesDaOs, MOTIVO_GARANTIA_ORIGINAL,
  type Atendido, type LinhaOs, type Participante,
} from "./executor";
import { emLotesDeIds, lotesDeIds } from "@/lib/lotes-ids";
import { baseRecebida, recebimentosDasOrigens, regrasAtivas, type RecebimentoDaVenda } from "./servidor";
import { quemFezOOriginal, servicosOriginais, type ServicosOriginais } from "./garantia-server";
import type { ComissaoRetrato } from "@/lib/tecnico/comissao";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { retornoDiasDaEmpresa } from "@/lib/desempenho/retorno-dias-server";
import { ocorrenciaDoTecnico } from "@/lib/desempenho/retornos-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { diferencas, valorDaTrilha } from "@/lib/auditoria/trilha";

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const DIA_MS = 86_400_000;
/** OS sem comissão ainda só entra na conta se mexeu nos últimos dias (a de 6 meses atrás não muda mais) */
export const JANELA_GERACAO_DIAS = 180;

/** A unidade (atividade × equipamento × linha), sem a pessoa: o que a trava de qualidade olha */
const chaveDaUnidade = (u: { atividadeId: string | null; equipamentoId: string | null; linhaId: string }) => `${u.atividadeId ?? "-"}:${u.equipamentoId ?? "-"}:${u.linhaId}`;

const travarEmpresa = (tx: Prisma.TransactionClient, empresaId: string) => tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(hashtext(${`comissoes:${empresaId}`}))`;
/**
 * Um dia inteiro (23/12): abrir uma OS no app refaz a comissão DELA. Com a trava da empresa inteira, 5 técnicos abrindo
 * o app juntos ficavam em fila, cada um segurando uma conexão, e o servidor parava 10 s. A conta de OS dadas trava só
 * essas OS e divide a trava da empresa: OS diferentes andam juntas; a conta da empresa inteira (o fechamento, a troca
 * de regra) continua esperando e barrando todas.
 */
async function travarOs(tx: Prisma.TransactionClient, empresaId: string, osIds: readonly string[]) {
  await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock_shared(hashtext(${`comissoes:${empresaId}`}))`;
  // Numa consulta só, sempre na mesma ordem (duas contas com OS em comum não se travam uma à outra)
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('comissoes-os:' || os.id))::text AS ok FROM unnest(${[...new Set(osIds)].sort()}::text[]) WITH ORDINALITY AS os(id, n)`;
}

/**
 * Prefixo do "usuário" de quem não tem login. QA-59 (decisão do Edione): colaborador sem login continua colaborador —
 * entra na divisão e RECEBE a parte dele, gravada sem usuário e com o colaborador (`tecnicoId`), no nome dele.
 * No serviço feito antes da data de corte da empresa vale a conta de antes: entrava na divisão e não recebia.
 */
const SEM_LOGIN = "sem-login:";
const ehSemLogin = (usuarioId: string) => usuarioId.startsWith(SEM_LOGIN);
/** A pessoa de uma comissão gravada, na mesma chave da divisão (o login ou "sem-login:" + o colaborador) */
const pessoaDaComissao = (c: { usuarioId: string | null; tecnicoId: string | null }) => c.usuarioId ?? (c.tecnicoId ? `${SEM_LOGIN}${c.tecnicoId}` : "");

/**
 * Cada colaborador da atividade como participante da divisão: o usuário (login) pelo e-mail — o mesmo vínculo da
 * COM-1, ao contrário. Quem não tem login entra com "sem-login:" + o colaborador.
 */
export async function participantesDosTecnicos(db: Prisma.TransactionClient, empresaId: string, tecnicoIds: string[], incluirInativos = false): Promise<Map<string, Participante>> {
  const r = new Map<string, Participante>();
  if (!tecnicoIds.length) return r;
  const tecnicos = await db.tecnico.findMany({ where: { empresaId, id: { in: tecnicoIds } }, select: { id: true, nome: true, email: true, cargoId: true } });
  const emails = [...new Set(tecnicos.map((t) => (t.email ?? "").trim().toLowerCase()).filter(Boolean))];
  const usuarios = emails.length ? await db.usuario.findMany({ where: { empresaId, ...(incluirInativos ? {} : { ativo: true }), email: { in: emails, mode: "insensitive" } }, select: { id: true, nome: true, email: true } }) : [];
  for (const t of tecnicos) {
    const u = usuarios.find((x) => !!t.email && x.email.trim().toLowerCase() === t.email.trim().toLowerCase());
    r.set(t.id, u ? { usuarioId: u.id, tecnicoId: t.id, cargoId: t.cargoId, nome: u.nome } : { usuarioId: `${SEM_LOGIN}${t.id}`, tecnicoId: t.id, cargoId: t.cargoId, nome: t.nome });
  }
  return r;
}

/**
 * As OS RESOLVIDAS: toda comissão liberada por inteiro e paga em fechamento, e nada mexido depois do último deles — nem a
 * OS, nem a atividade, nem o aceite, nem (na comissão por recebimento) a fatura e a conta: um estorno traz a OS de volta. O fechamento refaz a conta
 * de tudo antes de pagar, então elas já estão certas. A conta renegociada fica de fora (o dinheiro dela muda em outra
 * conta), e também o serviço ainda no prazo de retorno. Sem isso, o fechamento relia todas as OS desde a primeira regra:
 * com 1.300, passava do limite de 2 minutos e não abria.
 */
async function osResolvidas(db: Prisma.TransactionClient, empresaId: string, agora: Date, dias: number): Promise<Set<string>> {
  const noPrazo = new Date(agora.getTime() - dias * DIA_MS);
  const r = await db.$queryRaw<{ id: string }[]>`
    WITH situacao AS (
      SELECT c.ordem_servico_id AS os_id, c.valor = sum(l.valor) AND bool_and(COALESCE(f.situacao, '') = 'FECHADO') AS paga, max(f.fechado_em) AS em, c.quando = 'RECEBIMENTO' AS pelo_dinheiro
      FROM comissoes c LEFT JOIN comissao_lancamentos l ON l.comissao_id = c.id LEFT JOIN desempenho_fechamentos f ON f.id = l.fechamento_id
      WHERE c.empresa_id = ${empresaId} AND c.ordem_servico_id IS NOT NULL GROUP BY c.id
    ), pagas AS MATERIALIZED (
      SELECT o.id, s.em, s.pelo_dinheiro, o.orcamento_origem_id, o.atualizado_em
      FROM (SELECT os_id, max(em) AS em, bool_or(pelo_dinheiro) AS pelo_dinheiro FROM situacao GROUP BY os_id HAVING bool_and(COALESCE(paga, false))) s JOIN ordens_servico o ON o.id = s.os_id
    ), faturas AS MATERIALIZED (
      SELECT p.id, p.em, i.medicao_id FROM pagas p JOIN medicao_itens i ON i.ordem_servico_id = p.id WHERE p.pelo_dinheiro
      UNION SELECT p.id, p.em, i.medicao_id FROM pagas p JOIN medicao_itens i ON i.orcamento_id = p.orcamento_origem_id WHERE p.pelo_dinheiro
      UNION SELECT p.id, p.em, x.medicao_id FROM pagas p JOIN relatorios_os x ON x.ordem_servico_id = p.id WHERE p.pelo_dinheiro AND x.medicao_id IS NOT NULL
    ), contas AS (
      SELECT c.medicao_id, c.atualizado_em, c.status FROM contas_receber c WHERE c.empresa_id = ${empresaId} AND c.medicao_id IS NOT NULL
      UNION ALL SELECT m.medicao_id, c.atualizado_em, c.status FROM contas_receber c JOIN contas_receber m ON m.id = c.lancamento_id WHERE c.empresa_id = ${empresaId} AND m.medicao_id IS NOT NULL
    ), mexidas AS (
      SELECT id FROM pagas WHERE atualizado_em > em
      UNION SELECT p.id FROM pagas p JOIN atividades_os a ON a.ordem_servico_id = p.id WHERE a.atualizado_em > p.em OR a.concluida_em >= ${noPrazo}
      UNION SELECT id FROM pagas WHERE pelo_dinheiro AND id NOT IN (SELECT id FROM faturas)
      UNION SELECT p.id FROM pagas p JOIN os_aceites x ON x.ordem_servico_id = p.id WHERE x.atualizado_em > p.em
      UNION SELECT f.id FROM faturas f JOIN medicoes m ON m.id = f.medicao_id WHERE m.atualizado_em > f.em
      UNION SELECT f.id FROM faturas f JOIN contas c ON c.medicao_id = f.medicao_id WHERE c.atualizado_em > f.em OR c.status = 'RENEGOCIADO'
    )
    SELECT id FROM pagas WHERE id NOT IN (SELECT id FROM mexidas)`;
  return new Set(r.map((x) => x.id));
}

/** As OS que entram na conta: as do filtro; ou as que já têm comissão do técnico e as que mexeram na janela, menos as resolvidas */
async function osDaConta(db: Prisma.TransactionClient, empresaId: string, filtro: { osIds?: string[]; usuarioId?: string }, agora: Date, dias: number): Promise<string[]> {
  if (filtro.osIds) return filtro.osIds;
  let tecnicoId: string | null = null;
  if (filtro.usuarioId) {
    const u = await db.usuario.findFirst({ where: { id: filtro.usuarioId, empresaId }, select: { email: true } });
    const t = u ? await db.tecnico.findFirst({ where: { empresaId, ativo: true, email: { equals: u.email.trim(), mode: "insensitive" } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true } }) : null;
    tecnicoId = t?.id ?? null;
  }
  const participa: Prisma.AtividadeOsWhereInput | null = filtro.usuarioId
    ? (tecnicoId ? { OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] } : null)
    : {};
  const [resolvidas, comComissao, recentes] = await Promise.all([
    osResolvidas(db, empresaId, agora, dias),
    db.comissao.findMany({ where: { empresaId, ordemServicoId: { not: null }, ...(filtro.usuarioId ? { usuarioId: filtro.usuarioId } : {}) }, select: { ordemServicoId: true }, distinct: ["ordemServicoId"] }),
    participa === null ? Promise.resolve([]) : db.ordemServico.findMany({
      where: { empresaId, status: { not: "CANCELADA" }, atualizadoEm: { gte: new Date(agora.getTime() - JANELA_GERACAO_DIAS * DIA_MS) }, atividades: { some: { status: { not: "CANCELADA" }, ...participa } } },
      select: { id: true },
    }),
  ]);
  return [...new Set([...comComissao.map((c) => c.ordemServicoId!), ...recentes.map((o) => o.id)])].filter((id) => !resolvidas.has(id));
}

export interface ResultadoExecutor { criadas: number; removidas: number; lancamentos: number; revisoes: number }

/**
 * Refaz as comissões do técnico das OS (todas as da conta, as do filtro, ou as de uma pessoa): gera as que passaram
 * na trava, tira as que deixaram de passar (sem nada liberado), abre a revisão do retorno e lança a diferença até o
 * alvo de cada uma. Sem regra de Executor e sem comissão do técnico na empresa, não faz nada.
 */
export async function sincronizarExecutor(empresaId: string, filtro: { osIds?: string[]; usuarioId?: string } = {}, agora: Date = new Date()): Promise<ResultadoExecutor> {
  const vazio: ResultadoExecutor = { criadas: 0, removidas: 0, lancamentos: 0, revisoes: 0 };
  const regras = (await regrasAtivas(empresaId)).filter((r) => r.papel === "EXECUTOR");
  if (!regras.length && !(await prisma.comissao.count({ where: { empresaId, ordemServicoId: { not: null } } }))) return vazio;
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoExecutorQuando: true, comissaoLiquidaImpostos: true, comissaoEquipeDesde: true } });
  const quandoHoje = (cfg?.comissaoExecutorQuando ?? "CONCLUSAO_OS") as QuandoExecutor;
  const liquida = cfg?.comissaoLiquidaImpostos ?? false;
  // CF-10: o prazo do retorno é o do Desempenho (um valor só)
  const dias = await retornoDiasDaEmpresa(empresaId);
  const equipeDesde = cfg?.comissaoEquipeDesde ?? null;
  // Os nomes da regra como eram (a descrição fica congelada na comissão)
  const [nomesU, nomesC, nomesS] = await Promise.all([
    prisma.usuario.findMany({ where: { empresaId, id: { in: regras.map((r) => r.usuarioId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
    prisma.cargo.findMany({ where: { empresaId, id: { in: regras.map((r) => r.cargoId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
    prisma.servico.findMany({ where: { empresaId, id: { in: regras.map((r) => r.servicoId).filter(Boolean) as string[] } }, select: { id: true, nome: true } }),
  ]);
  const nome = (l: { id: string; nome: string }[], id?: string | null) => l.find((x) => x.id === id)?.nome ?? null;

  return prisma.$transaction(async (tx) => {
    await (filtro.osIds ? travarOs(tx, empresaId, filtro.osIds) : travarEmpresa(tx, empresaId));
    const r = { ...vazio };
    for (const osIds of lotesDeIds(await osDaConta(tx, empresaId, filtro, agora, dias), OS_POR_LOTE)) {
      const feito = await sincronizarLote(tx, osIds, { empresaId, regras, quandoHoje, liquida, dias, agora, equipeDesde, nomeRegra: (rg) => descricaoDaRegra(rg, { pessoa: nome(nomesU, rg.usuarioId), cargo: nome(nomesC, rg.cargoId), servico: nome(nomesS, rg.servicoId) }) });
      r.criadas += feito.criadas; r.removidas += feito.removidas; r.lancamentos += feito.lancamentos; r.revisoes += feito.revisoes;
    }
    return r;
  }, { timeout: 120_000 });
}

interface CtxOs {
  empresaId: string; regras: Awaited<ReturnType<typeof regrasAtivas>>; quandoHoje: QuandoExecutor; liquida: boolean; dias: number; agora: Date;
  /** QA-59: a divisão em equipe vale para o serviço feito a partir daqui; antes, a conta de antes (null = sempre) */
  equipeDesde: Date | null;
  nomeRegra: (r: Awaited<ReturnType<typeof regrasAtivas>>[number]) => string;
}

const SELECT_OS = {
  id: true, numero: true, status: true, dataConclusao: true, equipamentoId: true, emGarantia: true, garantiaDeOsId: true, garantiaCortesiaMotivo: true,
  aceite: { select: { situacao: true, confirmadoEm: true } },
  itensOrcamento: {
    orderBy: { ordem: "asc" },
    select: {
      id: true, tipo: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true,
      servico: { select: { categoria: true } },
      materiais: { select: { custoUnit: true, quantidade: true, comportamento: true } },
      material: { select: { custoUnit: true } },
    },
  },
  atividades: {
    where: { status: { not: "CANCELADA" } },
    select: {
      id: true, tipoOsId: true, status: true, concluidaEm: true, iniciadaEm: true, ...SELECT_QUEM_CONTA,
      pausas: { select: { inicio: true, fim: true, motivo: true } },
      equipamentos: { select: { equipamentoId: true, feito: true, feitoEm: true, feitoPorId: true, refazer: true } },
    },
  },
} satisfies Prisma.OrdemServicoSelect;
type OsDaConta = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OS }>;

const SELECT_COMISSAO = {
  id: true, chave: true, usuarioId: true, tecnicoId: true, ordemServicoId: true, valor: true, quando: true, atividadeId: true, equipamentoId: true, itemId: true,
  regraId: true, base: true, taxa: true, baseValor: true, parte: true, divisao: true, quantidade: true,
  lancamentos: { select: { valor: true, fechamentoId: true } },
} satisfies Prisma.ComissaoSelect;
type ComissaoDaOs = Prisma.ComissaoGetPayload<{ select: typeof SELECT_COMISSAO }>;

/** Quantas OS são lidas de uma vez: cada consulta traz o lote inteiro, e não uma OS */
const OS_POR_LOTE = 500;

const porOs = (cs: ComissaoDaOs[]) => {
  const m = new Map<string, ComissaoDaOs[]>();
  for (const c of cs) { const l = m.get(c.ordemServicoId!); if (l) l.push(c); else m.set(c.ordemServicoId!, [c]); }
  return m;
};

/** A conta de um lote de OS: lê tudo de uma vez, calcula cada OS e grava só o que mudou. Uma OS não depende da outra. */
async function sincronizarLote(tx: Prisma.TransactionClient, osIds: string[], c: CtxOs): Promise<ResultadoExecutor> {
  const r: ResultadoExecutor = { criadas: 0, removidas: 0, lancamentos: 0, revisoes: 0 };
  const lidas = await tx.ordemServico.findMany({ where: { id: { in: osIds }, empresaId: c.empresaId }, select: SELECT_OS });
  if (!lidas.length) return r;
  const ids = lidas.map((o) => o.id);
  // D-34: na OS de garantia, quem fez o serviço original não recebe de novo (a cortesia paga normal)
  const originaisDe = new Map<string, ServicosOriginais>();
  for (const os of lidas) originaisDe.set(os.id, await servicosOriginais(tx, c.empresaId, os));
  const atividades = lidas.filter((o) => o.status !== "CANCELADA").flatMap((o) => o.atividades);
  const ler = async () => porOs(await tx.comissao.findMany({ where: { empresaId: c.empresaId, ordemServicoId: { in: ids } }, select: SELECT_COMISSAO }));
  const [todos, relatorios, horas, existentesDe] = await Promise.all([
    participantesDosTecnicos(tx, c.empresaId, [...new Set([...atividades.flatMap(quemConta), ...[...originaisDe.values()].flatMap((l) => l.flatMap((s) => s.todos))])], true),
    relatoriosDasAtividades(c.empresaId, atividades.filter((a) => a.equipamentos.some((e) => e.feito)).map((a) => ({ id: a.id, tipoOsId: a.tipoOsId, concluidaEm: a.concluidaEm ?? c.agora })), tx),
    // A9: as horas de cada um (só quando alguma regra divide "Pelas horas de cada um"), sem contar em dobro com as
    // outras atividades da pessoa no mesmo período
    c.regras.some((rg) => rg.divisao === "POR_HORAS") ? horasSemDobra(tx, c.empresaId, atividades) : new Map<string, number>(),
    ler(),
  ]);
  const pessoas = await participantesDosTecnicos(tx, c.empresaId, [...new Set(atividades.flatMap(quemConta))]);

  /* 1 e 2. o que deveria existir, comparado com o que existe: cria o que falta e tira o que deixou de valer (menos quando só a regra saiu) */
  const contas = lidas.map((os) => ({ os, ...contaDaOs(c, os, { originais: originaisDe.get(os.id)!, todos, pessoas, relatorios, horas }) }));
  const novas: Prisma.ComissaoCreateManyInput[] = [], apagar: string[] = [];
  let refeitas = 0;
  for (const { os, desejadas, regraSaiu, fezOOriginal } of contas) {
    const existentes = existentesDe.get(os.id) ?? [], chaves = new Set(existentes.map((e) => e.chave));
    const daOs = [...desejadas].filter(([k]) => !chaves.has(k)).map(([, v]) => v);
    novas.push(...daOs);
    // Inativar ou mudar a regra não apaga a prevista de quem continua no serviço ("As comissões já geradas ficam"). Só sai
    // quando a regra de hoje dá a mesma unidade a outra pessoa: o serviço passa para ela, e a soma não passa de 100%.
    const paraOutraPessoa = new Set(daOs.map(unidadeDe));
    const semValer = existentes.filter((e) => !e.chave || !desejadas.has(e.chave));
    const ficam = new Set(semValer.filter((e) => !paraOutraPessoa.has(unidadeDe(e)) && regraSaiu(e, pessoaDaComissao(e))
      && !fezOOriginal(e.equipamentoId, { tecnicoId: e.tecnicoId, pessoa: pessoaDaComissao(e) })));
    const unidadesQueFicam = new Set([...ficam].map(unidadeDe));
    for (const e of semValer) if (!e.lancamentos.length && !ficam.has(e)) apagar.push(e.id);
    // PJ4.2b (decisão 4): a que ainda é só PREVISTA (nada liberado) é refeita com a conta de hoje da OS — o equipamento
    // vinculado depois muda a parte de cada unidade, e a soma não pode passar de 100% da linha. A regra congelada
    // (a mesma regra, base e taxa) continua; a já liberada ou paga fica como está.
    for (const e of existentes) {
      const d = e.chave && !e.lancamentos.length ? desejadas.get(e.chave) : undefined;
      if (!d || unidadesQueFicam.has(unidadeDe(e)) || !refazerPrevista(e, d)) continue;
      await tx.comissao.update({ where: { id: e.id, empresaId: c.empresaId }, data: { valor: d.valor, baseValor: d.baseValor, parte: d.parte, divisao: d.divisao, quantidade: d.quantidade, descricao: d.descricao } });
      refeitas++;
    }
  }
  // sem-empresa: cada linha leva o empresaId (contaDaOs)
  if (novas.length) r.criadas = (await tx.comissao.createMany({ data: novas, skipDuplicates: true })).count;
  if (apagar.length) r.removidas = (await tx.comissao.deleteMany({ where: { id: { in: apagar }, empresaId: c.empresaId } })).count;
  const vivasDe = novas.length || apagar.length || refeitas ? await ler() : existentesDe;
  const comComissao = contas.filter(({ os }) => vivasDe.get(os.id)?.length);
  if (!comComissao.length) return r;

  /* 3. o retorno no mesmo equipamento: abre a revisão */
  if (c.dias > 0) r.revisoes = await abrirRevisoes(tx, c, comComissao.map(({ os }) => ({ ...os, vivas: vivasDe.get(os.id)! })));
  const revisoesDe = new Map<string, string[]>();
  for (const x of await emLotesDeIds(comComissao.flatMap(({ os }) => vivasDe.get(os.id)!.map((v) => v.id)), (lote) => tx.comissaoRevisao.findMany({ where: { empresaId: c.empresaId, comissaoId: { in: lote } }, select: { comissaoId: true, situacao: true } })))
    revisoesDe.set(x.comissaoId, [...(revisoesDe.get(x.comissaoId) ?? []), x.situacao]);

  /* 4. leva cada uma ao alvo do gatilho */
  const peloRecebido = comComissao.filter(({ os }) => vivasDe.get(os.id)!.some((v) => v.quando === "RECEBIMENTO")).map(({ os }) => os.id);
  const recebidos = await recebimentosDasOrigens(tx, c.empresaId, peloRecebido.map((osId) => ({ osId })));
  const recebidoDe = new Map(peloRecebido.map((id, i) => [id, recebidos[i]]));
  const novos = comComissao.flatMap((k) => lancamentosDaOs(c, k, vivasDe.get(k.os.id)!, recebidoDe.get(k.os.id) ?? { faturas: [], ultimaData: null, entradas: [] }, revisoesDe));
  if (novos.length) r.lancamentos = (await tx.comissaoLancamento.createMany({ data: novos })).count;
  return r;
}

interface LidoDoLote {
  originais: ServicosOriginais; todos: Map<string, Participante>; pessoas: Map<string, Participante>;
  relatorios: Awaited<ReturnType<typeof relatoriosDasAtividades>>; horas: Map<string, number>;
}
interface ContaDaOs {
  viva: boolean; desejadas: Map<string, Prisma.ComissaoCreateManyInput>; naAtividade: Set<string>;
  fezOOriginal: (equipamentoId: string | null, p: { tecnicoId: string | null; pessoa: string }) => boolean;
  /** A regra que deu esta comissão foi inativada, ou mudou e não vale mais para a pessoa neste item */
  regraSaiu: (e: { atividadeId: string | null; equipamentoId: string | null; itemId: string | null; regraId: string | null }, pessoa: string) => boolean;
}
const unidadeDe = (e: { atividadeId?: string | null; equipamentoId?: string | null; itemId?: string | null }) =>
  chaveDaUnidade({ atividadeId: e.atividadeId ?? null, equipamentoId: e.equipamentoId ?? null, linhaId: e.itemId ?? "" });

/** As comissões que a OS deveria ter hoje */
function contaDaOs(c: CtxOs, os: OsDaConta, { originais, todos, pessoas, relatorios, horas }: LidoDoLote): ContaDaOs {
  const viva = os.status !== "CANCELADA";
  const fezOOriginal = (equipamentoId: string | null, p: { tecnicoId: string | null; pessoa: string }) =>
    quemFezOOriginal(originais, equipamentoId).some((id) => id === p.tecnicoId || todos.get(id)?.usuarioId === p.pessoa);

  // O que DEVERIA existir (só com a OS viva)
  const desejadas = new Map<string, Prisma.ComissaoCreateManyInput>();
  // PJ4: a trava de qualidade é da UNIDADE (serviço feito + relatório completo) e da pessoa ainda estar na atividade.
  // Não depende de a regra continuar ativa, do login continuar ativo nem do cargo: a comissão já nascida é congelada.
  const naAtividade = new Set<string>();
  let regraSaiu: ContaDaOs["regraSaiu"] = () => false;
  if (viva) {
    const linhas: LinhaOs[] = os.itensOrcamento.map((l) => {
      const inclusos = l.materiais.filter((m) => m.comportamento === "INCLUSO_NO_SERVICO");
      const custo = l.tipo === "PRODUTO"
        ? (l.material?.custoUnit == null ? null : round2(num(l.material.custoUnit) * num(l.quantidade)))
        : inclusos.some((m) => m.custoUnit == null) ? null : round2(inclusos.reduce((s, m) => s + num(m.custoUnit) * num(m.quantidade), 0));
      return { id: l.id, tipo: l.tipo === "PRODUTO" ? "PRODUTO" : "SERVICO", servicoId: l.servicoId, categoria: l.servico?.categoria ?? null, descricao: l.descricao, quantidade: l.quantidade, valorTotal: l.valorTotal, custo };
    });
    const vinculados = new Set([os.equipamentoId, ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))].filter(Boolean) as string[]);
    // O equipamento atendido em mais de uma atividade conta UMA vez: a última em que foi feito. A26: o "Atender de novo
    // (refazer)" conta de novo, na atividade dele (o vínculo marcado de propósito)
    const ultimo = new Map<string, { atividadeId: string; feitoEm: Date; feitoPorId: string | null }>();
    const refeitos: { equipamentoId: string; atividadeId: string; feitoPorId: string | null }[] = [];
    // QA-59: quando o equipamento foi feito (decide se vale a divisão em equipe ou a conta de antes)
    const feitoEm = new Map<string, Date>();
    for (const a of os.atividades) for (const e of a.equipamentos) {
      if (!e.feito) continue;
      feitoEm.set(`${a.id}|${e.equipamentoId}`, e.feitoEm ?? new Date(0));
      if (e.refazer) { refeitos.push({ equipamentoId: e.equipamentoId, atividadeId: a.id, feitoPorId: e.feitoPorId }); continue; }
      const t = e.feitoEm ?? new Date(0);
      const ja = ultimo.get(e.equipamentoId);
      if (!ja || t > ja.feitoEm) ultimo.set(e.equipamentoId, { atividadeId: a.id, feitoEm: t, feitoPorId: e.feitoPorId });
    }
    // A trava de qualidade: o relatório do equipamento completo (a mesma regra que libera a conclusão no app)
    const completo = (atividadeId: string, equipamentoId: string) => (relatorios.get(atividadeId) ?? []).some((x: { equipamentoId: string; completo: boolean }) => x.equipamentoId === equipamentoId && x.completo);
    const atendidos: Atendido[] = [
      ...[...ultimo.entries()].map(([equipamentoId, u]) => ({ atividadeId: u.atividadeId, equipamentoId, feitoPorId: u.feitoPorId })),
      ...refeitos,
    ]
      .filter((u) => completo(u.atividadeId, u.equipamentoId))
      .map((u) => ({ atividadeId: u.atividadeId, equipamentoId: u.equipamentoId, feitoPorTecnicoId: u.feitoPorId }));
    // OS sem equipamento: a linha vale com a OS concluída, para os técnicos de todas as atividades
    const semEquipamento = vinculados.size === 0;
    const unidades = semEquipamento ? (os.status === "CONCLUIDA" ? unidadesDaOs(linhas, 0, []) : []) : unidadesDaOs(linhas, vinculados.size, atendidos);
    // A9: quem conta é quem estava (os presentes informados pelo app; sem a informação, todos os escolhidos)
    const tecnicosDe = (a: (typeof os.atividades)[number]) => quemConta(a);
    const horasDe = (tecnicoId: string, atividadeId: string | null) => (atividadeId
      ? horas.get(`${atividadeId}|${tecnicoId}`) ?? 0
      : os.atividades.reduce((s, a) => s + (horas.get(`${a.id}|${tecnicoId}`) ?? 0), 0));
    const participantesDe = (atividadeId: string | null): Participante[] => {
      const ids = atividadeId ? tecnicosDe(os.atividades.find((a) => a.id === atividadeId)!) : os.atividades.flatMap(tecnicosDe);
      const porUsuario = new Map<string, Participante>();
      for (const id of ids) {
        const p = pessoas.get(id);
        if (!p) continue;
        const ja = porUsuario.get(p.usuarioId);
        // O mesmo login em dois cadastros de colaborador: uma pessoa só na divisão, com as horas somadas
        if (ja) { if (ja.tecnicoId !== id) ja.horas = (ja.horas ?? 0) + horasDe(id, atividadeId); continue; }
        porUsuario.set(p.usuarioId, { ...p, horas: horasDe(id, atividadeId) });
      }
      return [...porUsuario.values()];
    };
    for (const u of unidades) {
      const ids = u.atividadeId ? tecnicosDe(os.atividades.find((a) => a.id === u.atividadeId)!) : os.atividades.flatMap(tecnicosDe);
      for (const id of ids) { const p = todos.get(id); if (p) naAtividade.add(`${chaveDaUnidade(u)}|${p.usuarioId}`); }
    }
    // QA-59: o serviço feito antes da data de corte da empresa fica com a conta de antes (nada do passado é refeito)
    const momento = (u: (typeof unidades)[number]) => (u.atividadeId && u.equipamentoId ? feitoEm.get(`${u.atividadeId}|${u.equipamentoId}`) : null) ?? os.dataConclusao ?? c.agora;
    const legado = (u: (typeof unidades)[number]) => !!c.equipeDesde && momento(u) < c.equipeDesde;
    if (c.regras.length) for (const u of unidades) {
      const antes = legado(u);
      for (const k of comissoesDaUnidade(u, participantesDe(u.atividadeId), c.regras, c.liquida, { legado: antes })) {
        const semLogin = ehSemLogin(k.participante.usuarioId);
        if (semLogin && antes) continue; // a conta de antes: sem login entrava na divisão e não recebia
        if (fezOOriginal(u.equipamentoId, { tecnicoId: k.participante.tecnicoId, pessoa: k.participante.usuarioId })) continue;
        const chave = chaveDoExecutor(os.id, u, k.participante.usuarioId);
        desejadas.set(chave, {
          empresaId: c.empresaId, orcamentoId: null, ordemServicoId: os.id, atividadeId: u.atividadeId, equipamentoId: u.equipamentoId, chave,
          // QA-59: sem login, a comissão é do colaborador (sem usuário, no nome dele)
          usuarioId: semLogin ? null : k.participante.usuarioId, tecnicoId: k.participante.tecnicoId, beneficiarioNome: k.participante.nome, papel: "EXECUTOR",
          itemTipo: u.item.tipo, itemId: u.linhaId, descricao: u.item.descricao, quantidade: u.item.quantidade,
          regraId: k.regra.id, regraDescricao: c.nomeRegra(k.regra), base: k.regra.base, baseValor: k.baseValor, taxa: k.taxa, valor: k.valor,
          parte: k.parte, divisao: k.divisao, quando: c.quandoHoje, liquidaImpostos: c.liquida, criadoEm: c.agora,
        });
      }
    }
    regraSaiu = (e, pessoa) => {
      const daUnidade = chaveDaUnidade({ atividadeId: e.atividadeId, equipamentoId: e.equipamentoId, linhaId: e.itemId ?? "" });
      if (!naAtividade.has(`${daUnidade}|${pessoa}`)) return false;
      if (!c.regras.some((rg) => rg.id === e.regraId)) return true;
      const u = unidades.find((x) => chaveDaUnidade(x) === daUnidade);
      const p = u && participantesDe(u.atividadeId).find((x) => x.usuarioId === pessoa);
      return !!u && !!p && regraVencedora(c.regras, p, u.item, "EXECUTOR")?.id !== e.regraId;
    };
  }

  return { viva, desejadas, naAtividade, fezOOriginal, regraSaiu };
}


/** A diferença até o alvo do gatilho, comissão a comissão */
function lancamentosDaOs(
  c: CtxOs, { os, viva, desejadas, naAtividade, fezOOriginal }: ContaDaOs & { os: OsDaConta }, vivas: ComissaoDaOs[],
  rec: Pick<RecebimentoDaVenda, "faturas" | "ultimaData" | "entradas"> & Partial<RecebimentoDaVenda>, revisoesDe: Map<string, string[]>,
): Prisma.ComissaoLancamentoCreateManyInput[] {
  // PJ4.2b (decisão 1): com a OS toda faturada, a fração é sobre o total faturado (receber tudo libera 100%)
  const totalOs = baseRecebida(os.itensOrcamento.reduce((s, l) => s + num(l.valorTotal), 0), rec);
  const aceite = os.aceite?.situacao === "CONFIRMADO";
  const novos: Prisma.ComissaoLancamentoCreateManyInput[] = [];
  for (const v of vivas) {
    const estado = {
      osViva: viva, qualidade: !!v.chave && (desejadas.has(v.chave) || naAtividade.has(`${chaveDaUnidade({ atividadeId: v.atividadeId, equipamentoId: v.equipamentoId, linhaId: v.itemId ?? "" })}|${pessoaDaComissao(v)}`)), osConcluida: os.status === "CONCLUIDA", aceite,
      fracao: fracaoRecebida(rec.faturas, totalOs), revisao: piorRevisao(revisoesDe.get(v.id) ?? []),
    };
    const quando = v.quando as QuandoExecutor;
    const ja = round2(v.lancamentos.reduce((s, l) => s + num(l.valor), 0));
    // D-34: marcada como garantia depois de liberada, sai o que ainda não entrou num fechamento; o já pago fica
    const semGarantia = fezOOriginal(v.equipamentoId, { tecnicoId: v.tecnicoId, pessoa: pessoaDaComissao(v) });
    const pago = Math.max(0, round2(v.lancamentos.filter((l) => l.fechamentoId).reduce((s, l) => s + num(l.valor), 0)));
    const alvo = alvoDoExecutor({ valor: num(v.valor), quando }, estado, ja);
    const mov = movimentoNecessario(semGarantia ? Math.min(alvo, pago) : alvo, ja);
    if (!mov) continue;
    // PJ4: a liberação por recebimento vai para o mês em que cada parte do dinheiro entrou
    if (mov.tipo === "LIBERACAO" && quando === "RECEBIMENTO") {
      for (const p of liberacaoPorMes({ valorComissao: num(v.valor), totalVenda: totalOs, jaLiberado: ja, valor: mov.valor, entradas: rec.entradas, reserva: rec.ultimaData ?? c.agora }))
        novos.push({ empresaId: c.empresaId, comissaoId: v.id, usuarioId: v.usuarioId, tipo: mov.tipo, valor: p.valor, data: p.data, motivo: MOTIVO_EXECUTOR[quando] });
      continue;
    }
    const data = mov.tipo === "ESTORNO" ? c.agora
      : quando === "CONCLUSAO_OS" ? os.dataConclusao ?? c.agora
      : quando === "ACEITE" ? os.aceite?.confirmadoEm ?? c.agora
      : rec.ultimaData ?? c.agora;
    novos.push({
      empresaId: c.empresaId, comissaoId: v.id, usuarioId: v.usuarioId, tipo: mov.tipo, valor: mov.valor, data,
      motivo: mov.tipo === "ESTORNO" ? (semGarantia && alvo > pago ? MOTIVO_GARANTIA_ORIGINAL : motivoDoEstornoExecutor(estado)) : MOTIVO_EXECUTOR[quando],
    });
  }
  return novos;
}

/**
 * Retorno: outra OS no MESMO equipamento, aberta até N dias depois do serviço, que "volta" deste serviço (o último
 * antes dela). Fica de fora o que é serviço previsto (OS de orçamento ou de ocorrência do PMOC), e o técnico que
 * REGISTROU o problema no serviço (Atenção no checklist, ocorrência ou serviço adicional). A definição é a do
 * Desempenho (lib/desempenho/retornos-server): o equipamento da atividade de retorno e a ocorrência que o técnico
 * registrou (nem a automática da OS nem a reclamação do cliente). Só aqui o serviço feito conta antes de a atividade
 * concluir: a comissão já nasceu, e a revisão a segura antes de liberar.
 * Só contam as OS dos TIPOS DE RETORNO (a mesma lista do Desempenho, editável também em Configurações › Comissões):
 * sem nenhum tipo marcado, a revisão de retorno fica desligada. Uma revisão por comissão × OS do retorno.
 */
async function abrirRevisoes(tx: Prisma.TransactionClient, c: CtxOs, oss: (OsDaConta & { vivas: ComissaoDaOs[] })[]): Promise<number> {
  const alvos = oss.map((os) => ({ ...os, comEquip: os.vivas.filter((v) => v.atividadeId && v.equipamentoId) })).filter((o) => o.comEquip.length);
  if (!alvos.length) return 0;
  // Sem tipo marcado, a revisão fica desligada
  const tiposRetorno = (await tx.desempenhoTipoRetorno.findMany({ where: { empresaId: c.empresaId }, select: { tipoOsId: true } })).map((t) => t.tipoOsId);
  if (!tiposRetorno.length) return 0;
  const todasComEquip = alvos.flatMap((o) => o.comEquip);
  const equipIds = [...new Set(todasComEquip.map((v) => v.equipamentoId!))], atividadeIds = [...new Set(todasComEquip.map((v) => v.atividadeId!))];
  // Primeiro as OS de retorno (poucas); os serviços, só dos equipamentos que têm alguma
  const feitos = alvos.flatMap((o) => o.atividades.flatMap((a) => a.equipamentos.flatMap((e) => (e.feito && e.feitoEm ? [e.feitoEm.getTime()] : []))));
  if (!feitos.length) return 0;
  const candidatas = await emLotesDeIds(equipIds, (lote) => tx.ordemServico.findMany({
    where: {
      empresaId: c.empresaId, status: { not: "CANCELADA" }, orcamentoOrigemId: null, pmocOcorrenciasCorretivas: { none: {} },
      criadoEm: { gt: new Date(feitos.reduce((a, b) => Math.min(a, b))), lte: new Date(c.agora.getTime()) },
      OR: [{ equipamentoId: { in: lote } }, { atividades: { some: { tipoOsId: { in: tiposRetorno }, status: { not: "CANCELADA" }, equipamentos: { some: { equipamentoId: { in: lote } } } } } }],
      atividades: { some: { tipoOsId: { in: tiposRetorno }, status: { not: "CANCELADA" } } },
    },
    select: { id: true, numero: true, criadoEm: true, equipamentoId: true, atividades: { where: { tipoOsId: { in: tiposRetorno }, status: { not: "CANCELADA" } }, select: { equipamentos: { select: { equipamentoId: true } } } } },
  }));
  if (!candidatas.length) return 0;
  const retornosDe = new Map<string, Map<string, (typeof candidatas)[number]>>();
  for (const ret of candidatas) for (const eq of [ret.equipamentoId, ...ret.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))]) {
    if (!eq) continue;
    retornosDe.set(eq, (retornosDe.get(eq) ?? new Map()).set(ret.id, ret));
  }
  const servicosDe = new Map<string, { equipamentoId: string; atividadeId: string; feitoEm: Date | null; atividade: { ordemServicoId: string }; equipamento: { nome: string | null; marca: string; modelo: string } }[]>();
  for (const s of await emLotesDeIds(equipIds.filter((x) => retornosDe.has(x)), (lote) => tx.atividadeEquipamento.findMany({
    where: { equipamentoId: { in: lote }, feito: true, atividade: { empresaId: c.empresaId, status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } } },
    select: { equipamentoId: true, atividadeId: true, feitoEm: true, atividade: { select: { ordemServicoId: true } }, equipamento: { select: { nome: true, marca: true, modelo: true } } },
  }))) { const l = servicosDe.get(s.equipamentoId); if (l) l.push(s); else servicosDe.set(s.equipamentoId, [s]); }
  // O serviço desta comissão (a atividade dela, no equipamento dela, com a data em que foi feito)
  const servicoDa = (osId: string, v: ComissaoDaOs) => servicosDe.get(v.equipamentoId!)?.find((s) => s.atividadeId === v.atividadeId && s.atividade.ordemServicoId === osId && s.feitoEm);
  const osIds = alvos.map((o) => o.id);
  const [atencoes, ocorrencias, adicionais] = await Promise.all([
    emLotesDeIds(atividadeIds, (lote) => tx.checklistResposta.findMany({ where: { atividade: { empresaId: c.empresaId }, atividadeId: { in: lote }, status: "ATENCAO" }, select: { atividadeId: true, equipamentoId: true } })),
    tx.pmocOcorrencia.findMany({ where: { ...ocorrenciaDoTecnico(c.empresaId), OR: [{ atividadeId: { in: atividadeIds } }, { ordemServicoId: { in: osIds } }] }, select: { atividadeId: true, ordemServicoId: true, equipamentoId: true } }),
    emLotesDeIds(atividadeIds, (lote) => tx.servicoAdicional.findMany({ where: { empresaId: c.empresaId, atividadeId: { in: lote } }, select: { atividadeId: true, equipamentoId: true } })),
  ]);
  /** Onde o técnico registrou o problema: "atividade|equipamento" ou "os|equipamento"; sem equipamento, vale para todos */
  const registros = new Set<string>();
  for (const a of atencoes) registros.add(`${a.atividadeId}|${a.equipamentoId}`);
  for (const o of ocorrencias) for (const onde of [o.atividadeId, o.ordemServicoId]) if (onde) registros.add(`${onde}|${o.equipamentoId ?? "*"}`);
  for (const s of adicionais) registros.add(`${s.atividadeId}|${s.equipamentoId ?? "*"}`);
  const registrou = (osId: string, atividadeId: string, equipamentoId: string) =>
    [atividadeId, osId].some((onde) => registros.has(`${onde}|${equipamentoId}`) || registros.has(`${onde}|*`));
  const novas: Prisma.ComissaoRevisaoCreateManyInput[] = [];
  for (const os of alvos) for (const v of os.comEquip) {
    const eq = v.equipamentoId!;
    const servico = servicoDa(os.id, v);
    if (!servico || registrou(os.id, v.atividadeId!, eq)) continue;
    const noEquip = (servicosDe.get(eq) ?? []).filter((s) => s.feitoEm).map((s) => ({ atividadeId: s.atividadeId, ordemServicoId: s.atividade.ordemServicoId, feitoEm: s.feitoEm! }));
    for (const ret of retornosDe.get(eq)?.values() ?? []) {
      if (ret.id === os.id || !ehOrigemDoRetorno(noEquip, { ordemServicoId: ret.id, abertaEm: ret.criadoEm }, c.dias, { atividadeId: v.atividadeId! })) continue;
      const dias = Math.max(0, Math.round((ret.criadoEm.getTime() - servico.feitoEm!.getTime()) / DIA_MS));
      const equip = [servico.equipamento.nome, servico.equipamento.marca, servico.equipamento.modelo].filter(Boolean).join(" ") || "equipamento";
      novas.push({
        empresaId: c.empresaId, comissaoId: v.id, osRetornoId: ret.id, equipamentoId: eq,
        descricao: `${ret.numero} aberta ${dias === 1 ? "1 dia" : `${dias} dias`} depois do serviço da ${os.numero} em ${equip}`.slice(0, 300),
      });
    }
  }
  if (!novas.length) return 0;
  // sem-empresa: cada linha leva o empresaId
  return (await tx.comissaoRevisao.createMany({ data: novas, skipDuplicates: true })).count;
}

/**
 * PJ4.2b (decisão 4) — a comissão PREVISTA (sem nenhum lançamento) existente deve ser refeita pela desejada de hoje?
 * Só com a MESMA regra congelada (regra, base e taxa) e algum número diferente (valor, base em R$, parte, divisão,
 * quantidade). Regra trocada ou desativada não mexe (a regra fica congelada na comissão).
 */
export function refazerPrevista(
  e: { regraId: string | null; base: string; taxa: unknown; valor: unknown; baseValor: unknown; parte: unknown; divisao: string | null; quantidade: unknown },
  d: { regraId?: string | null; base: string; taxa: unknown; valor: unknown; baseValor: unknown; parte?: unknown; divisao?: string | null; quantidade: unknown },
): boolean {
  if (!e.regraId || e.regraId !== d.regraId || e.base !== d.base || Math.abs(num(e.taxa) - num(d.taxa)) > 1e-9) return false;
  const dif = (a: unknown, b: unknown, eps: number) => Math.abs(num(a) - num(b)) > eps;
  return dif(e.valor, d.valor, 0.004) || dif(e.baseValor, d.baseValor, 0.004) || dif(e.parte, d.parte ?? 1, 0.00004) || (e.divisao ?? null) !== (d.divisao ?? null) || dif(e.quantidade, d.quantidade, 0.0004);
}

/* ───────── o que a regra pega do passado (Configurações › Comissões) ───────── */

/**
 * Quantas OS já atendidas a regra do técnico alcança ao ser salva: as mesmas da conta (alteradas na janela), com
 * serviço feito, linha do tipo da regra e a pessoa ou o cargo dela na atividade. É um teto ("até N"): o relatório
 * completo, a divisão e a regra mais específica só a conta de cada OS resolve. Regra de vendedor ou contrato = 0.
 */
export async function osJaFeitasDaRegra(
  empresaId: string, r: Pick<RegraComissao, "papel" | "quemTipo" | "usuarioId" | "cargoId" | "sobreTipo" | "servicoId" | "categoria">, agora: Date = new Date(),
): Promise<number> {
  if (r.papel !== "EXECUTOR" || r.sobreTipo === "CONTRATOS") return 0;
  let tecnico: Prisma.TecnicoWhereInput | null = null;
  if (r.quemTipo === "PESSOA") {
    const u = r.usuarioId ? await prisma.usuario.findFirst({ where: { id: r.usuarioId, empresaId }, select: { email: true } }) : null;
    if (!u) return 0;
    tecnico = { email: { equals: u.email.trim(), mode: "insensitive" } };
  } else if (r.quemTipo === "CARGO") tecnico = { cargoId: r.cargoId ?? "" };
  const linha: Prisma.OsItemOrcamentoWhereInput = r.sobreTipo === "PECAS" ? { tipo: "PRODUTO" } : { tipo: { not: "PRODUTO" } };
  if (r.sobreTipo === "SERVICO") linha.servicoId = r.servicoId ?? "";
  if (r.sobreTipo === "CATEGORIA") {
    const servicos = await prisma.servico.findMany({ where: { empresaId, categoria: { not: null } }, select: { id: true, categoria: true } });
    linha.servicoId = { in: servicos.filter((s) => mesmaCategoria(s.categoria, r.categoria)).map((s) => s.id) };
  }
  const daPessoa: Prisma.AtividadeOsWhereInput = tecnico ? { OR: [{ tecnico }, { tecnicosEquipe: { some: { tecnico } } }] } : {};
  return prisma.ordemServico.count({
    where: {
      empresaId, status: { not: "CANCELADA" }, atualizadoEm: { gte: new Date(agora.getTime() - JANELA_GERACAO_DIAS * DIA_MS) },
      itensOrcamento: { some: linha }, atividades: { some: { status: { not: "CANCELADA" }, ...daPessoa } },
      OR: [{ status: "CONCLUIDA" }, { atividades: { some: { status: { not: "CANCELADA" }, equipamentos: { some: { feito: true } } } } }],
    },
  });
}

/* ───────── o teto (Configurações › Comissões) ───────── */

export const MSG_TETO_REPETIDO = "Já existe um teto para esta pessoa/cargo. Edite o que existe.";
export const MSG_TETO_REFERENCIA = "Pessoa ou cargo não encontrado nesta empresa. Atualize a página.";

export async function tetosDaEmpresa(empresaId: string) {
  const ts = await prisma.comissaoTeto.findMany({
    where: { empresaId }, orderBy: [{ quemTipo: "desc" }, { criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, quemTipo: true, usuarioId: true, cargoId: true, valor: true, ativo: true, usuario: { select: { nome: true } }, cargo: { select: { nome: true } } },
  });
  return ts.map((t) => ({ id: t.id, quemTipo: t.quemTipo as "PESSOA" | "CARGO", usuarioId: t.usuarioId, cargoId: t.cargoId, valor: num(t.valor), ativo: t.ativo, nome: t.usuario?.nome ?? t.cargo?.nome ?? "—" }));
}

/** Cria ou edita um teto: a pessoa/o cargo precisa ser da empresa e não pode haver dois tetos para o mesmo alvo. */
export async function salvarTeto(empresaId: string, d: { quemTipo: "PESSOA" | "CARGO"; usuarioId?: string | null; cargoId?: string | null; valor: number; ativo?: boolean }, id?: string, usuarioId?: string | null):
  Promise<{ ok: true; id: string } | { ok: false; status: number; erro: string }> {
  const antes = id ? await tetoParaTrilha(empresaId, id) : null;
  if (id && !antes) return { ok: false, status: 404, erro: "Teto não encontrado. Atualize a página." };
  const dados = { quemTipo: d.quemTipo, usuarioId: d.quemTipo === "PESSOA" ? d.usuarioId ?? null : null, cargoId: d.quemTipo === "CARGO" ? d.cargoId ?? null : null, valor: round2(d.valor), ativo: d.ativo ?? true };
  const existe = dados.usuarioId ? await prisma.usuario.count({ where: { id: dados.usuarioId, empresaId } }) : await prisma.cargo.count({ where: { id: dados.cargoId ?? "", empresaId } });
  if (!existe) return { ok: false, status: 400, erro: MSG_TETO_REFERENCIA };
  const repetido = await prisma.comissaoTeto.count({ where: { empresaId, quemTipo: dados.quemTipo, usuarioId: dados.usuarioId, cargoId: dados.cargoId, ...(id ? { id: { not: id } } : {}) } });
  if (repetido) return { ok: false, status: 409, erro: MSG_TETO_REPETIDO };
  if (id) {
    await prisma.comissaoTeto.update({ where: { id }, data: dados });
    const depois = await tetoParaTrilha(empresaId, id);
    const mudancas = diferencas([{ key: "nome", label: "Para" }, { key: "valor", label: "Valor", formato: "moeda" }, { key: "ativo", label: "Ativo", formato: "simnao" }], antes!, depois ?? {});
    if (mudancas.length) await registrarTrilha({ empresaId, usuarioId, grupo: "COMISSAO", acao: "Alterou o teto de comissão de", nome: antes!.nome, mudancas });
    return { ok: true, id };
  }
  const t = await prisma.comissaoTeto.create({ data: { ...dados, empresaId }, select: { id: true } });
  await registrarTrilha({ empresaId, usuarioId, grupo: "COMISSAO", acao: "Criou o teto de comissão de", nome: (await tetoParaTrilha(empresaId, t.id))?.nome, mudancas: [`Valor: ${valorDaTrilha(dados.valor, "moeda")}`] });
  return { ok: true, id: t.id };
}

export async function excluirTeto(empresaId: string, id: string, usuarioId?: string | null): Promise<boolean> {
  const era = await tetoParaTrilha(empresaId, id);
  if (!(await prisma.comissaoTeto.deleteMany({ where: { id, empresaId } })).count) return false;
  await registrarTrilha({ empresaId, usuarioId, grupo: "COMISSAO", acao: "Excluiu o teto de comissão de", nome: era?.nome, mudancas: [`Valor: ${valorDaTrilha(era?.valor, "moeda")}`] });
  return true;
}

async function tetoParaTrilha(empresaId: string, id: string) {
  const t = await prisma.comissaoTeto.findFirst({ where: { id, empresaId }, select: { valor: true, ativo: true, usuario: { select: { nome: true } }, cargo: { select: { nome: true } } } });
  return t && { nome: t.usuario?.nome ?? t.cargo?.nome ?? "—", valor: num(t.valor), ativo: t.ativo };
}

/* ───────── a revisão do retorno (Desempenho › Fechamento) ───────── */

export interface RevisaoNaTela {
  id: string; situacao: "A_REVISAR" | "ESTORNAR" | "MANTER"; descricao: string; beneficiario: string; usuarioId: string | null;
  osNumero: string; valor: number; motivo: string | null; decididoPorNome: string | null; decididoEm: string | null; criadoEm: string;
  /** Decidida e o mês ainda aberto: a decisão pode ser trocada */
  podeTrocar: boolean;
  /** As decisões trocadas, da mais recente para a mais antiga */
  trocas: { em: string; por: string; de: "ESTORNAR" | "MANTER"; para: "ESTORNAR" | "MANTER"; motivo: string; motivoAnterior: string | null }[];
}

/** O mês fechou para a decisão: a competência em que foi decidida está fechada, ou o acerto dela já entrou num fechamento */
const mesDaDecisao = (em: Date) => chaveDiaBR(em).slice(0, 7);
const LANCAMENTOS_FECHADOS = { where: { fechamento: { situacao: "FECHADO" } }, select: { criadoEm: true } } as const;
const decisaoFechada = (r: { decididoEm: Date | null; comissao: { lancamentos: { criadoEm: Date }[] } }, fechados: Set<string>) =>
  !!r.decididoEm && (fechados.has(mesDaDecisao(r.decididoEm)) || r.comissao.lancamentos.some((l) => l.criadoEm >= r.decididoEm!));

/** As revisões da empresa: as abertas primeiro, depois as últimas decididas (as 30 mais recentes) */
export async function revisoesDaEmpresa(empresaId: string): Promise<RevisaoNaTela[]> {
  const sel = {
    id: true, situacao: true, descricao: true, motivo: true, decididoPorNome: true, decididoEm: true, criadoEm: true,
    comissao: { select: { beneficiarioNome: true, usuarioId: true, valor: true, ordemServico: { select: { numero: true, chamadoNumero: true } }, lancamentos: LANCAMENTOS_FECHADOS } },
    trocas: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { criadoEm: true, porNome: true, de: true, para: true, motivo: true, motivoAnterior: true } },
  } satisfies Prisma.ComissaoRevisaoSelect;
  const [abertas, decididas, fechados] = await Promise.all([
    prisma.comissaoRevisao.findMany({ where: { empresaId, situacao: "A_REVISAR" }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: sel }),
    prisma.comissaoRevisao.findMany({ where: { empresaId, situacao: { not: "A_REVISAR" } }, orderBy: [{ decididoEm: "desc" }, { id: "desc" }], select: sel }),
    prisma.desempenhoFechamento.findMany({ where: { empresaId, situacao: "FECHADO" }, select: { competencia: true } }).then((l) => new Set(l.map((f) => f.competencia))),
  ]);
  return [...abertas, ...decididas].map((r) => ({
    id: r.id, situacao: r.situacao as RevisaoNaTela["situacao"], descricao: r.descricao, beneficiario: r.comissao.beneficiarioNome, usuarioId: r.comissao.usuarioId,
    osNumero: r.comissao.ordemServico?.chamadoNumero ?? r.comissao.ordemServico?.numero ?? "", valor: num(r.comissao.valor), motivo: r.motivo,
    decididoPorNome: r.decididoPorNome, decididoEm: r.decididoEm?.toISOString() ?? null, criadoEm: r.criadoEm.toISOString(),
    podeTrocar: r.situacao !== "A_REVISAR" && !decisaoFechada(r, fechados),
    trocas: r.trocas.map((t) => ({ em: t.criadoEm.toISOString(), por: t.porNome, de: t.de as "ESTORNAR" | "MANTER", para: t.para as "ESTORNAR" | "MANTER", motivo: t.motivo, motivoAnterior: t.motivoAnterior })),
  }));
}

/**
 * O encarregado decide: ESTORNAR (o retorno conta: a comissão vai a zero, o que já foi pago desconta no mês seguinte)
 * ou MANTER (libera normalmente). Com motivo; ninguém decide a própria. A decisão pode ser trocada até o mês fechar
 * (decisão do Edione, 22/12), com o registro de quem trocou. A conta da OS é refeita na hora.
 */
export async function decidirRevisao(empresaId: string, id: string, d: { decisao: "ESTORNAR" | "MANTER"; motivo: string }, autor: { usuarioId: string; nome: string }, agora: Date = new Date()):
  Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const { MSG_REVISAR_PROPRIA, MSG_REVISAO_DECIDIDA, MSG_REVISAO_MES_FECHADO, MSG_REVISAO_MUDOU } = await import("./executor");
  const r = await prisma.comissaoRevisao.findFirst({
    where: { id, empresaId },
    select: {
      id: true, situacao: true, motivo: true, decididoPorNome: true, decididoEm: true,
      comissao: { select: { usuarioId: true, ordemServicoId: true, lancamentos: LANCAMENTOS_FECHADOS } },
    },
  });
  if (!r) return { ok: false, status: 404, erro: "Revisão não encontrada. Atualize a página." };
  if (r.comissao.usuarioId === autor.usuarioId) return { ok: false, status: 403, erro: MSG_REVISAR_PROPRIA };
  if (r.situacao === d.decisao) return { ok: false, status: 409, erro: MSG_REVISAO_DECIDIDA };
  const troca = r.situacao !== "A_REVISAR";
  if (troca && r.decididoEm) {
    const competencia = mesDaDecisao(r.decididoEm);
    const fechado = await prisma.desempenhoFechamento.count({ where: { empresaId, competencia, situacao: "FECHADO" } });
    if (decisaoFechada(r, new Set(fechado ? [competencia] : []))) return { ok: false, status: 409, erro: MSG_REVISAO_MES_FECHADO };
  }
  const motivo = d.motivo.trim();
  const mudou = await prisma.$transaction(async (tx) => {
    // A decisão lida é a condição: duas pessoas ao mesmo tempo não gravam uma por cima da outra
    const { count } = await tx.comissaoRevisao.updateMany({
      where: { id, empresaId, situacao: r.situacao, decididoEm: r.decididoEm },
      data: { situacao: d.decisao, motivo, decididoPorId: autor.usuarioId, decididoPorNome: autor.nome, decididoEm: agora },
    });
    if (!count) return false;
    if (troca) await tx.comissaoRevisaoTroca.create({
      data: {
        empresaId, revisaoId: id, de: r.situacao, para: d.decisao, motivo, porId: autor.usuarioId, porNome: autor.nome, criadoEm: agora,
        motivoAnterior: r.motivo, decididoPorAnterior: r.decididoPorNome, decididoEmAnterior: r.decididoEm,
      },
    });
    return true;
  });
  if (!mudou) return { ok: false, status: 409, erro: MSG_REVISAO_MUDOU };
  if (r.comissao.ordemServicoId) await sincronizarExecutor(empresaId, { osIds: [r.comissao.ordemServicoId] }, agora);
  return { ok: true };
}

/** Quantas revisões estão abertas (o aviso do fechamento e o sino) */
export const revisoesAbertas = (empresaId: string) => prisma.comissaoRevisao.count({ where: { empresaId, situacao: "A_REVISAR" } });

/* ───────── COM-2B: o que o app do técnico recebe (no retrato da atividade) ───────── */

// O formato é do app (lib/tecnico/comissao): o servidor só preenche
export type { ComissaoRetrato };

/**
 * A comissão do técnico logado nesta atividade, para o app mostrar AO VIVO (também sem sinal): a mesma conta do
 * servidor (unidade, regra que vence para ele, divisão), supondo cada equipamento da atividade feito e completo.
 * Só o valor dele — nenhuma regra, base, custo ou valor de colega vai para o aparelho. null = a empresa não paga
 * técnico, a OS foi cancelada, a pessoa não está na atividade ou a OS não tem equipamento.
 */
export async function comissaoParaRetrato(empresaId: string, atividadeId: string, usuarioId: string): Promise<ComissaoRetrato | null> {
  const regras = (await regrasAtivas(empresaId)).filter((r) => r.papel === "EXECUTOR");
  if (!regras.length) return null;
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId, status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } },
    select: {
      id: true, ordemServicoId: true, ...SELECT_QUEM_CONTA, equipamentos: { select: { equipamentoId: true, feito: true, feitoPorId: true } },
      ordemServico: {
        select: {
          id: true, emGarantia: true, garantiaDeOsId: true, garantiaCortesiaMotivo: true, equipamentoId: true,
          atividades: { where: { status: { not: "CANCELADA" } }, select: { equipamentos: { select: { equipamentoId: true } } } },
          itensOrcamento: { select: { id: true, tipo: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { categoria: true } }, materiais: { select: { custoUnit: true, quantidade: true, comportamento: true } }, material: { select: { custoUnit: true } } } },
        },
      },
    },
  });
  if (!a || !a.equipamentos.length) return null;
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { comissaoLiquidaImpostos: true } });
  // A9: os presentes (sem a informação, todos). "Pelas horas de cada um" ainda sem horas (a atividade não terminou)
  // mostra a parte igual, como prévia
  const tecnicoIds = quemConta(a);
  const pessoas = await prisma.$transaction((tx) => participantesDosTecnicos(tx, empresaId, tecnicoIds));
  const participantes = tecnicoIds.map((id) => pessoas.get(id)).filter((p): p is Participante => !!p);
  const eu = participantes.find((p) => p.usuarioId === usuarioId);
  if (!eu) return null;
  // D-34: quem fez o serviço original não recebe de novo na OS de garantia
  const originais = await servicosOriginais(prisma, empresaId, a.ordemServico);
  const doOriginal = await prisma.$transaction((tx) => participantesDosTecnicos(tx, empresaId, [...new Set(originais.flatMap((s) => s.todos))], true));
  const linhas: LinhaOs[] = a.ordemServico.itensOrcamento.map((l) => {
    const inclusos = l.materiais.filter((m) => m.comportamento === "INCLUSO_NO_SERVICO");
    const custo = l.tipo === "PRODUTO"
      ? (l.material?.custoUnit == null ? null : round2(num(l.material.custoUnit) * num(l.quantidade)))
      : inclusos.some((m) => m.custoUnit == null) ? null : round2(inclusos.reduce((s, m) => s + num(m.custoUnit) * num(m.quantidade), 0));
    return { id: l.id, tipo: l.tipo === "PRODUTO" ? "PRODUTO" : "SERVICO", servicoId: l.servicoId, categoria: l.servico?.categoria ?? null, descricao: l.descricao, quantidade: l.quantidade, valorTotal: l.valorTotal, custo };
  });
  const vinculados = new Set([a.ordemServico.equipamentoId, ...a.ordemServico.atividades.flatMap((x) => x.equipamentos.map((e) => e.equipamentoId))].filter(Boolean) as string[]);
  const porEquipamento: Record<string, number> = {};
  for (const e of a.equipamentos) {
    if (quemFezOOriginal(originais, e.equipamentoId).some((id) => id === eu.tecnicoId || doOriginal.get(id)?.usuarioId === usuarioId)) continue;
    // "Para quem executou": quem já marcou; ainda não marcado, quem está com o aparelho (é ele quem vai marcar)
    const unidades = unidadesDaOs(linhas, vinculados.size, [{ atividadeId: a.id, equipamentoId: e.equipamentoId, feitoPorTecnicoId: e.feito ? e.feitoPorId : eu.tecnicoId }]);
    const valor = round2(unidades.flatMap((u) => comissoesDaUnidade(u, participantes, regras, cfg?.comissaoLiquidaImpostos ?? false)).filter((k) => k.participante.usuarioId === usuarioId).reduce((s, k) => s + k.valor, 0));
    if (valor > 0) porEquipamento[e.equipamentoId] = valor;
  }
  const ja = await prisma.comissao.findMany({ where: { empresaId, usuarioId, atividadeId, equipamentoId: { not: null } }, select: { equipamentoId: true, valor: true } });
  const confirmadas: Record<string, number> = {};
  for (const c of ja) confirmadas[c.equipamentoId!] = round2((confirmadas[c.equipamentoId!] ?? 0) + num(c.valor));
  return { porEquipamento, confirmadas };
}
