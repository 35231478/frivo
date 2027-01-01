/**
 * A17 (segunda rodada, item 1): a fila "CONFERIR MATERIAIS" (Operacional), lado do SERVIDOR. Regras puras em
 * lib/materiais/regras.
 *
 * Entra na fila a OS CONCLUÍDA da empresa com:
 *  - material lançado em campo (sem os estornados); ou
 *  - nada lançado num tipo de OS que usa material, quando o material era esperado: o tipo é "Obrigatório" ou a OS tem
 *    previsto pelo material do campo dos serviços. (OS antiga sem previsto e sem material não inunda a fila.)
 *    Com "Não usei material" em todas as visitas e nenhum material orçado nem separado, não há o que conferir: fica fora.
 * A conferência é por OS (quem e quando). Corrigir uma linha é a correção de sempre do material do campo
 * (PATCH /api/ordens/[id]/materiais-campo/[linhaId]), que deixa o histórico na OS.
 *
 * Desligada em Configurações (conferir_materiais = false): a fila não lista nada e a aprovação é recusada.
 *
 * Ficha da OS, parte 5 (etapa A conferir, lib/os/conferencia): no modo TODAS (padrão) entram também as OS concluídas
 * com ALGO A COBRAR (itens, material do campo, adicional a cobrar) a partir de `conferencia_desde`, com ou sem destaque.
 * E, com "Faturar espera a conferência", Faturar e Gerar medição da OS a conferir são recusados (`respostaPortaoConferencia`).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { previstoDasOs } from "@/lib/materiais/previsto-server";
import { destaquesDaOs, toleranciaValida, type Destaque, type ItemPrevisto } from "@/lib/materiais/regras";
import { modoMateriais, mostraPassoMateriais } from "@/lib/tecnico/materiais-concluir";
import { NextResponse } from "next/server";
import { temModulo } from "@/lib/modulos/servidor";
import { pode, permissoesDoUsuario } from "@/lib/permissoes";
import {
  MSG_FATURAR_ESPERA_CONFERENCIA, etapaDaEmpresa, faturarEsperaConferencia, situacaoConferir,
  type EtapaConferir,
} from "@/lib/os/conferencia";

export const POR_PAGINA_CONFERENCIA = 50;
export const ACAO_MATERIAIS_CONFERIDOS = "Materiais conferidos";

export type SituacaoFila = "pendentes" | "conferidas";

export interface LinhaLancada { id: string; produtoId: string | null; descricao: string; unidade: string; quantidade: number; tecnico: string | null; corrigido: boolean }
export interface ItemFila {
  id: string; numero: string; cliente: string; concluidaEm: string | null; tipos: string[]; tecnicos: string[];
  lancados: LinhaLancada[]; previstos: ItemPrevisto[]; destaques: Destaque[];
  conferidoEm: string | null; conferidoPor: string | null;
}

export interface ConfigConferencia extends EtapaConferir { toleranciaPct: number; desde: Date }
export async function configConferencia(empresaId: string): Promise<ConfigConferencia> {
  const [c, financeiro] = await Promise.all([
    prisma.configuracao.findUnique({
      where: { empresaId },
      select: { conferirMateriais: true, materiaisToleranciaPct: true, conferenciaQuais: true, faturarEsperaConferencia: true, conferenciaDesde: true },
    }),
    temModulo(empresaId, "financeiro"),
  ]);
  return {
    ...etapaDaEmpresa(c, financeiro),
    toleranciaPct: toleranciaValida(c?.materiaisToleranciaPct ?? undefined),
    // sem a linha de configuração (empresa que nunca salvou), a etapa começa agora: nenhuma OS antiga entra
    desde: c?.conferenciaDesde ?? new Date(),
  };
}

/** Algo a cobrar, no banco (o espelho de `temAlgoACobrar`): itens, material do campo não removido, adicional a cobrar */
export const ALGO_A_COBRAR: Prisma.OrdemServicoWhereInput[] = [
  { itensOrcamento: { some: {} } },
  { materiaisCampo: { some: { removidoEm: null } } },
  { servicosAdicionais: { some: { statusCobranca: "COBRAR" } } },
];

/**
 * As OS que passam em `base` E em pelo menos um dos `ramos`, todas, na ordem da fila: o mesmo que
 * `findMany({ where: { AND: [base, { OR: ramos }] }, orderBy: [{ dataConclusao: dir }, { id: "asc" }] })`.
 *
 * Por quê: com vários "existe" dentro de um OU, o banco testa cada OS concluída da empresa uma a uma (dezenas de
 * milhares depois de anos de uso) e a estimativa de custo dispara a compilação JIT do Postgres (mais de 1 s por
 * consulta). Cada ramo sozinho vira uma junção barata, e a união (só id e data) é ordenada aqui: sem data de conclusão,
 * por último no "asc" e primeiro no "desc", como o banco ordena. Sem teto: o total e o valor contam todas.
 */
export async function idsDosRamos(base: Prisma.OrdemServicoWhereInput, ramos: Prisma.OrdemServicoWhereInput[], dir: "asc" | "desc"): Promise<string[]> {
  return unirRamos(await lerRamos(base, ramos), dir);
}
type OsDoRamo = { id: string; dataConclusao: Date | null };
const lerRamos = (base: Prisma.OrdemServicoWhereInput, ramos: Prisma.OrdemServicoWhereInput[]): Promise<OsDoRamo[][]> =>
  Promise.all(ramos.map((ramo) => prisma.ordemServico.findMany({ where: { AND: [base, ramo] }, select: { id: true, dataConclusao: true } })));
function unirRamos(porRamo: readonly OsDoRamo[][], dir: "asc" | "desc"): string[] {
  const uniao = new Map<string, number>();
  for (const lista of porRamo) for (const o of lista) uniao.set(o.id, o.dataConclusao ? o.dataConclusao.getTime() : Infinity);
  const sinal = dir === "asc" ? 1 : -1;
  return [...uniao].sort(([ia, a], [ib, b]) => (a === b ? (ia < ib ? -1 : 1) : (a < b ? -1 : 1) * sinal)).map(([id]) => id);
}

/** As OS que entram na fila, sem o "OU" dos motivos (ramosDaFila): empresa, concluída, situação, escopo e busca */
function baseDaFila(empresaId: string, quem: QuemVe, situacao: SituacaoFila, busca?: string): Prisma.OrdemServicoWhereInput {
  const t = (busca ?? "").trim();
  return {
    empresaId, status: "CONCLUIDA", ...filtroOrdens(quem),
    materiaisConferidosEm: situacao === "pendentes" ? null : { not: null },
    ...(t && { OR: [{ numero: { contains: t, mode: "insensitive" } }, { chamadoNumero: { contains: t, mode: "insensitive" } }, { cliente: { nome: { contains: t, mode: "insensitive" } } }] }),
  };
}

/**
 * Os motivos para a OS entrar na fila (basta um; o "esperado" sem material é conferido depois, com o previsto). Cada
 * motivo vira uma consulta própria: com os "existe" dentro de um OU, o banco testava cada OS concluída da empresa uma
 * a uma (dezenas de milhares depois de anos de uso); sozinho, cada um vira uma junção.
 */
function ramosDaFila(cfg: ConfigConferencia, situacao: SituacaoFila): { ramos: Prisma.OrdemServicoWhereInput[]; doPrevisto: number } {
  const obrigatorio = { status: { not: "CANCELADA" as const }, tipoOs: { materiaisAoConcluir: "OBRIGATORIO" } };
  const ramos: Prisma.OrdemServicoWhereInput[] = [
    { materiaisCampo: { some: { removidoEm: null } } },
    // tipo que usa (Opcional, o padrão) com serviço que tem material do campo (o previsto confirma abaixo)
    {
      atividades: { some: { status: { not: "CANCELADA" }, OR: [{ tipoOsId: null }, { tipoOs: { OR: [{ materiaisAoConcluir: null }, { materiaisAoConcluir: { not: "NAO_USA" } }] } }] } },
      itensOrcamento: { some: { servico: { materiaisEquipamento: { some: {} } } } },
    },
    // sem material, com material esperado: tipo Obrigatório. A que já foi conferida continua entre as conferidas; a
    // pendente entra quando ninguém respondeu "Não usei material" ou quando há produto orçado ou material separado
    ...(situacao === "conferidas" ? [{ atividades: { some: obrigatorio } }] : [
      { atividades: { some: { ...obrigatorio, semMaterialEm: null } } },
      { atividades: { some: obrigatorio }, itensOrcamento: { some: { tipo: "PRODUTO" as const } } },
      { atividades: { some: obrigatorio }, materiais: { some: {} } },
    ]),
    // parte 5, modo TODAS: a concluída com algo a cobrar, a partir de quando a etapa foi ligada (um ramo por "algo")
    ...(cfg.quais === "TODAS" ? ALGO_A_COBRAR.map((algo) => ({ dataConclusao: { gte: cfg.desde }, ...algo })) : []),
  ];
  return { ramos, doPrevisto: 1 };
}

/** A fila, paginada, com os destaques de cada OS. `null` = a fila está desligada na empresa */
export async function filaConferencia(
  empresaId: string, quem: QuemVe, op: { situacao?: SituacaoFila; busca?: string; pagina?: number } = {},
): Promise<{ itens: ItemFila[]; total: number; pagina: number; porPagina: number; toleranciaPct: number } | null> {
  const cfg = await configConferencia(empresaId);
  if (!cfg.ligada) return null;
  const situacao = op.situacao ?? "pendentes";
  const pagina = Math.max(1, Math.floor(op.pagina ?? 1));
  // Os ids na ordem da fila; só a página pedida é montada (lançado, previsto e destaques)
  const ids = await idsNaFila(empresaId, quem, situacao, cfg, op.busca);
  const inicio = (pagina - 1) * POR_PAGINA_CONFERENCIA;
  const daPagina = ids.slice(inicio, inicio + POR_PAGINA_CONFERENCIA);
  const montados = await montarItens(empresaId, daPagina, cfg.toleranciaPct);
  const itens = daPagina.map((id) => montados.get(id)).filter((x): x is ItemFila => !!x);
  return { itens, total: ids.length, pagina, porPagina: POR_PAGINA_CONFERENCIA, toleranciaPct: cfg.toleranciaPct };
}

/** Sem material lançado, a OS só entra quando o material era esperado: tipo que usa e (Obrigatório ou previsto) */
const materialEsperado = (modos: ReturnType<typeof modoMateriais>[], temPrevisto: boolean) =>
  modos.some(mostraPassoMateriais) && (modos.includes("OBRIGATORIO") || temPrevisto);

/**
 * OS DA FILA, a regra única (a fila, o filtro "OS a conferir" da lista de OS, o aviso na OS e o contador do
 * painel de Pendências): o filtro do banco traz os candidatos; a OS sem material lançado só fica quando o material
 * era esperado (o previsto é lido só para essas). Pendentes: as mais antigas primeiro; conferidas: as mais recentes.
 * Sem teto: o total da fila e o número do painel contam todas.
 */
async function idsNaFila(empresaId: string, quem: QuemVe, situacao: SituacaoFila, cfg: ConfigConferencia, busca?: string, osId?: string): Promise<string[]> {
  const base: Prisma.OrdemServicoWhereInput = { ...(await ignorarAcento("OrdemServico", empresaId, baseDaFila(empresaId, quem, situacao, busca))), ...(osId && { id: osId }) };
  const { ramos, doPrevisto } = ramosDaFila(cfg, situacao);
  const porRamo = await lerRamos(base, ramos);
  const ids = unirRamos(porRamo, situacao === "pendentes" ? "asc" : "desc");
  // Material lançado, tipo Obrigatório ou algo a cobrar já põem a OS na fila. Só a que veio apenas pelo previsto
  // precisa de conferência: ler os detalhes de todas levava 1 s com anos de OS por conferir
  const certas = new Set(porRamo.flatMap((lista, i) => (i === doPrevisto ? [] : lista.map((o) => o.id))));
  const duvida = ids.filter((id) => !certas.has(id));
  if (!duvida.length) return ids;
  const comTipos = await prisma.ordemServico.findMany({
    where: { empresaId, id: { in: duvida } },
    select: { id: true, atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { materiaisAoConcluir: true } } } } },
  });
  const usam = comTipos.filter((c) => materialEsperado(c.atividades.map((a) => modoMateriais(a.tipoOs)), true)).map((c) => c.id);
  const previstos = usam.length ? await previstoDasOs(empresaId, usam, { soAtendidos: true }) : new Map();
  const esperadas = new Set(usam.filter((id) => (previstos.get(id)?.itens.length ?? 0) > 0));
  return ids.filter((id) => certas.has(id) || esperadas.has(id));
}

/** As OS que esperam a conferência, no escopo de quem vê (o filtro da lista de OS e o contador). `null` = fila desligada */
export async function osPendentesConferencia(empresaId: string, quem: QuemVe): Promise<string[] | null> {
  const cfg = await configConferencia(empresaId);
  return cfg.ligada ? idsNaFila(empresaId, quem, "pendentes", cfg) : null;
}

export type SituacaoConferenciaOs = "pendente" | "conferida";
/**
 * A conferência de UMA OS (o aviso "A conferir" na seção Materiais da OS): a mesma regra da fila. `null` =
 * a fila está desligada, a OS não entra na fila (sem material e nada esperado) ou está fora do escopo de quem vê.
 */
export async function conferenciaDaOs(empresaId: string, quem: QuemVe, osId: string, configLida?: ConfigConferencia): Promise<{ situacao: SituacaoConferenciaOs; item: ItemFila } | null> {
  const cfg = configLida ?? await configConferencia(empresaId);
  if (!cfg.ligada) return null;
  for (const situacao of ["pendentes", "conferidas"] as const) {
    const [id] = await idsNaFila(empresaId, quem, situacao, cfg, undefined, osId);
    if (!id) continue;
    const item = (await montarItens(empresaId, [id], cfg.toleranciaPct)).get(id);
    return item ? { situacao: situacao === "pendentes" ? "pendente" : "conferida", item } : null;
  }
  return null;
}

/** Monta os itens das OS que já passaram pela regra da fila (`idsNaFila`) */
async function montarItens(empresaId: string, osIds: string[], toleranciaPct: number): Promise<Map<string, ItemFila>> {
  const saida = new Map<string, ItemFila>();
  if (!osIds.length) return saida;
  const [ordens, materiais, previstos, consumos] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { id: { in: osIds }, empresaId },
      select: {
        id: true, numero: true, chamadoNumero: true, dataConclusao: true, materiaisConferidosEm: true, materiaisConferidosPorId: true,
        cliente: { select: { nome: true } },
        atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true, materiaisAoConcluir: true } }, tecnico: { select: { nome: true } } } },
      },
    }),
    prisma.atividadeMaterial.findMany({
      where: { empresaId, ordemServicoId: { in: osIds }, removidoEm: null }, orderBy: { criadoEm: "asc" },
      select: { id: true, ordemServicoId: true, produtoId: true, descricao: true, unidade: true, quantidade: true, baixado: true, osMaterialId: true, doCliente: true, criadoPorId: true, corrigidoEm: true },
    }),
    previstoDasOs(empresaId, osIds, { soAtendidos: true }),
    // O consumo informado pelo escritório (sem uso do campo ligado): o mesmo produto lançado em campo pode ter saído duas vezes
    prisma.osMaterial.findMany({
      where: { ordemServicoId: { in: osIds }, ordemServico: { empresaId }, produtoId: { not: null }, quantidadeConsumida: { gt: 0 }, usosCampo: { none: { removidoEm: null } } },
      select: { ordemServicoId: true, produtoId: true, quantidadeConsumida: true },
    }),
  ]);
  const produtoIds = [...new Set(materiais.map((m) => m.produtoId).filter((x): x is string => !!x))];
  const usuarioIds = [...new Set([...materiais.map((m) => m.criadoPorId), ...ordens.map((o) => o.materiaisConferidosPorId)].filter((x): x is string => !!x))];
  const [produtos, usuarios] = await Promise.all([
    produtoIds.length ? prisma.produto.findMany({ where: { empresaId, id: { in: produtoIds }, controlaEstoque: true }, select: { id: true, saldo: true } }) : [],
    usuarioIds.length ? prisma.usuario.findMany({ where: { empresaId, id: { in: usuarioIds } }, select: { id: true, nome: true } }) : [],
  ]);
  const saldos = new Map(produtos.map((p) => [p.id, arred(Number(p.saldo))]));
  const nome = new Map(usuarios.map((u) => [u.id, u.nome]));
  const porOs = new Map<string, typeof materiais>();
  for (const m of materiais) porOs.set(m.ordemServicoId, [...(porOs.get(m.ordemServicoId) ?? []), m]);

  const doEscritorio = new Map<string, Map<string, number>>();
  for (const c of consumos) {
    const daOs = doEscritorio.get(c.ordemServicoId) ?? new Map<string, number>();
    daOs.set(c.produtoId!, arred((daOs.get(c.produtoId!) ?? 0) + Number(c.quantidadeConsumida)));
    doEscritorio.set(c.ordemServicoId, daOs);
  }

  for (const o of ordens) {
    const lancadas = porOs.get(o.id) ?? [];
    const semBaixa = new Map<string, number>();
    for (const m of lancadas) if (m.produtoId && !m.osMaterialId && !m.doCliente) semBaixa.set(m.produtoId, arred((semBaixa.get(m.produtoId) ?? 0) + Number(m.quantidade) - Number(m.baixado)));
    const modos = o.atividades.map((a) => modoMateriais(a.tipoOs));
    const tipoUsa = modos.some(mostraPassoMateriais);
    const previstosOs = previstos.get(o.id)?.itens ?? [];
    const lancados: LinhaLancada[] = lancadas.map((m) => ({
      id: m.id, produtoId: m.produtoId, descricao: m.descricao, unidade: m.unidade, quantidade: arred(Number(m.quantidade)),
      tecnico: m.criadoPorId ? nome.get(m.criadoPorId) ?? null : null, corrigido: !!m.corrigidoEm,
    }));
    saida.set(o.id, {
      id: o.id, numero: o.chamadoNumero ?? o.numero, cliente: o.cliente.nome, concluidaEm: o.dataConclusao?.toISOString() ?? null,
      tipos: [...new Set(o.atividades.map((a) => a.tipoOs?.nome).filter((x): x is string => !!x))],
      tecnicos: [...new Set(o.atividades.map((a) => a.tecnico?.nome).filter((x): x is string => !!x))],
      lancados, previstos: previstosOs,
      destaques: destaquesDaOs({
        tipoUsa, previstos: previstosOs, saldos, toleranciaPct, doEscritorio: doEscritorio.get(o.id), semBaixa,
        lancados: lancados.map((l) => ({ produtoId: l.produtoId, nome: l.descricao, unidade: l.unidade, quantidade: l.quantidade })),
      }),
      conferidoEm: o.materiaisConferidosEm?.toISOString() ?? null,
      conferidoPor: o.materiaisConferidosPorId ? nome.get(o.materiaisConferidosPorId) ?? null : null,
    });
  }
  return saida;
}

/** Quantas OS esperam conferência (o número do sino/menu). Fila desligada: 0 */
export async function contarPendentesConferencia(empresaId: string, quem: QuemVe): Promise<number> {
  return (await osPendentesConferencia(empresaId, quem))?.length ?? 0;
}

export class ErroConferencia extends Error { constructor(readonly status: number, msg: string) { super(msg); } }

/**
 * Aprova (em lote) a conferência dos materiais das OS escolhidas: marca quem e quando e deixa no histórico de cada
 * OS. Só OS da empresa, no escopo da pessoa, concluídas e ainda não conferidas (as outras são ignoradas: nada muda).
 */
export async function aprovarConferencia(empresaId: string, quem: QuemVe & { id: string }, osIds: readonly string[], agora = new Date()) {
  const cfg = await configConferencia(empresaId);
  if (!cfg.ligada) throw new ErroConferencia(409, "A conferência de materiais está desligada (Configurações › Conferência e estoque).");
  const ids = [...new Set(osIds)];
  if (!ids.length) throw new ErroConferencia(400, "Escolha ao menos uma OS.");
  return prisma.$transaction(async (tx) => {
    const ok = await tx.ordemServico.findMany({
      where: { id: { in: ids }, empresaId, status: "CONCLUIDA", materiaisConferidosEm: null, ...filtroOrdens(quem) }, select: { id: true },
    });
    const alvo = ok.map((o) => o.id);
    if (!alvo.length) return { conferidas: 0 };
    await tx.ordemServico.updateMany({ where: { id: { in: alvo }, materiaisConferidosEm: null }, data: { materiaisConferidosEm: agora, materiaisConferidosPorId: quem.id } });
    await tx.osHistorico.createMany({ data: alvo.map((ordemServicoId) => ({ ordemServicoId, usuarioId: quem.id, acao: ACAO_MATERIAIS_CONFERIDOS, detalhes: "Conferência dos materiais do campo aprovada" })) });
    return { conferidas: alvo.length };
  });
}

/**
 * Parte 5 — o PORTÃO da conferência para Faturar e Gerar medição da OS (o mesmo molde do portão da prestação de
 * contas, lib/estoque/devolucao-server). Com a etapa ligada e "Faturar espera a conferência", a OS que está na fila e
 * ainda não foi conferida é recusada (422) — se foi concluída a partir de `conferencia_desde`. `null` = segue. A medição do contrato montada na tela de medições não
 * passa por aqui, como no portão da prestação.
 */
export async function respostaPortaoConferencia(empresaId: string, quem: QuemVe, osId: string) {
  const cfg = await configConferencia(empresaId);
  if (!cfg.ligada || !cfg.faturarEspera) return null;
  const daOs = await conferenciaDaOs(empresaId, quem, osId);
  if (!faturarEsperaConferencia(cfg, situacaoConferir(daOs?.situacao), daOs?.item.concluidaEm, cfg.desde)) return null;
  return NextResponse.json({ erro: MSG_FATURAR_ESPERA_CONFERENCIA, conferencia: "A_CONFERIR" }, { status: 422 });
}

/**
 * O mesmo portão para muitas OS de uma vez (Faturar o mês): a mensagem de cada OS que ainda espera a conferência; a que
 * não está no mapa segue. Vale para a empresa toda (a fila inteira, sem o escopo de quem fatura): a OS é da empresa.
 */
export async function travasFaturarConferencia(empresaId: string, ordens: { id: string; dataConclusao: Date | null }[]): Promise<Map<string, string>> {
  const saida = new Map<string, string>();
  if (!ordens.length) return saida;
  const cfg = await configConferencia(empresaId);
  if (!cfg.ligada || !cfg.faturarEspera) return saida;
  const naFila = new Set(await idsNaFila(empresaId, {}, "pendentes", cfg));
  for (const o of ordens) {
    if (naFila.has(o.id) && faturarEsperaConferencia(cfg, "A_CONFERIR", o.dataConclusao, cfg.desde)) saida.set(o.id, MSG_FATURAR_ESPERA_CONFERENCIA);
  }
  return saida;
}

/**
 * Parte 5a: QUEM CONFERE nesta empresa (o selo "Com … para conferir" da OS, para quem não confere). Conta quem tem
 * "Conferir materiais" pelo perfil; o administrador master pode tudo, mas só entra quando ninguém mais tem a permissão
 * (senão o selo diria sempre "o administrativo"). Usuários ativos, em ordem de nome.
 */
export async function conferentesDaEmpresa(empresaId: string): Promise<string[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true },
    select: { nome: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
    orderBy: { nome: "asc" },
  });
  const pelaPermissao = usuarios.filter((u) => u.role !== "ADMIN" && u.role !== "SUPER_ADMIN"
    && pode(permissoesDoUsuario(u), "ordens", "conferirMateriais", u.role));
  const lista = pelaPermissao.length ? pelaPermissao : usuarios.filter((u) => u.role === "ADMIN");
  return lista.map((u) => u.nome);
}
