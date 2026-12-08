/**
 * A17 (segunda rodada, item 1): a fila "CONFERIR MATERIAIS" (Operacional), lado do SERVIDOR. Regras puras em
 * lib/materiais/regras.
 *
 * Entra na fila a OS CONCLUÍDA da empresa com:
 *  - material lançado em campo (sem os estornados); ou
 *  - nada lançado num tipo de OS que usa material, quando o material era esperado: o tipo é "Obrigatório" ou a OS tem
 *    previsto pelo material do campo dos serviços. (OS antiga sem previsto e sem material não inunda a fila.)
 * A conferência é por OS (quem e quando). Corrigir uma linha é a correção de sempre do material do campo
 * (PATCH /api/ordens/[id]/materiais-campo/[linhaId]), que deixa o histórico na OS.
 *
 * Desligada em Configurações (conferir_materiais = false): a fila não lista nada e a aprovação é recusada.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { previstoDasOs } from "@/lib/materiais/previsto-server";
import { destaquesDaOs, toleranciaValida, type Destaque, type ItemPrevisto } from "@/lib/materiais/regras";
import { modoMateriais, mostraPassoMateriais } from "@/lib/tecnico/materiais-concluir";

export const POR_PAGINA_CONFERENCIA = 50;
/** Quantas OS a fila lê de uma vez (a busca acha as outras) */
export const LIMITE_LEITURA_FILA = 1000;
export const ACAO_MATERIAIS_CONFERIDOS = "Materiais conferidos";

export type SituacaoFila = "pendentes" | "conferidas";

export interface LinhaLancada { id: string; produtoId: string | null; descricao: string; unidade: string; quantidade: number; tecnico: string | null; corrigido: boolean }
export interface ItemFila {
  id: string; numero: string; cliente: string; concluidaEm: string | null; tipos: string[]; tecnicos: string[];
  lancados: LinhaLancada[]; previstos: ItemPrevisto[]; destaques: Destaque[];
  conferidoEm: string | null; conferidoPor: string | null;
}

export async function configConferencia(empresaId: string) {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { conferirMateriais: true, materiaisToleranciaPct: true } });
  return { ligada: c?.conferirMateriais ?? true, toleranciaPct: toleranciaValida(c?.materiaisToleranciaPct ?? undefined) };
}

/** As OS que entram na fila (o filtro do banco; o "esperado" sem material é conferido depois, com o previsto) */
function ondeDaFila(empresaId: string, quem: QuemVe, situacao: SituacaoFila, busca?: string): Prisma.OrdemServicoWhereInput {
  const t = (busca ?? "").trim();
  return {
    empresaId, status: "CONCLUIDA", ...filtroOrdens(quem),
    materiaisConferidosEm: situacao === "pendentes" ? null : { not: null },
    ...(t && { OR: [{ numero: { contains: t, mode: "insensitive" } }, { chamadoNumero: { contains: t, mode: "insensitive" } }, { cliente: { nome: { contains: t, mode: "insensitive" } } }] }),
    AND: [{
      OR: [
        { materiaisCampo: { some: { removidoEm: null } } },
        // sem material, com material esperado: tipo Obrigatório...
        { atividades: { some: { status: { not: "CANCELADA" }, tipoOs: { materiaisAoConcluir: "OBRIGATORIO" } } } },
        // ...ou tipo que usa (Opcional, o padrão) com serviço que tem material do campo (o previsto confirma abaixo)
        {
          atividades: { some: { status: { not: "CANCELADA" }, OR: [{ tipoOsId: null }, { tipoOs: { OR: [{ materiaisAoConcluir: null }, { materiaisAoConcluir: { not: "NAO_USA" } }] } }] } },
          itensOrcamento: { some: { servico: { materiaisEquipamento: { some: {} } } } },
        },
      ],
    }],
  };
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
  const ids = await idsNaFila(empresaId, quem, situacao, op.busca);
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
 * OS DA FILA, a regra única (a fila, o filtro "Materiais a conferir" da lista de OS, o aviso na OS e o contador do
 * painel de Pendências): o filtro do banco traz os candidatos; a OS sem material lançado só fica quando o material
 * era esperado (o previsto é lido só para essas). Pendentes: as mais antigas primeiro; conferidas: as mais recentes.
 * Teto de leitura por consulta.
 */
async function idsNaFila(empresaId: string, quem: QuemVe, situacao: SituacaoFila, busca?: string, osId?: string): Promise<string[]> {
  const ordem: Prisma.OrdemServicoOrderByWithRelationInput[] = [{ dataConclusao: situacao === "pendentes" ? "asc" : "desc" }, { id: "asc" }];
  const candidatos = await prisma.ordemServico.findMany({
    where: { ...ondeDaFila(empresaId, quem, situacao, busca), ...(osId && { id: osId }) }, orderBy: ordem, take: LIMITE_LEITURA_FILA,
    select: {
      id: true,
      _count: { select: { materiaisCampo: { where: { removidoEm: null } } } },
      atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { materiaisAoConcluir: true } } } },
    },
  });
  const modosDa = (c: (typeof candidatos)[number]) => c.atividades.map((a) => modoMateriais(a.tipoOs));
  // Só a OS sem material lançado, num tipo que usa e não Obrigatório, depende do previsto
  const semLancado = candidatos.filter((c) => !c._count.materiaisCampo && !materialEsperado(modosDa(c), false) && materialEsperado(modosDa(c), true));
  const previstos = semLancado.length ? await previstoDasOs(empresaId, semLancado.map((c) => c.id), { soAtendidos: true }) : new Map();
  return candidatos
    .filter((c) => c._count.materiaisCampo > 0 || materialEsperado(modosDa(c), (previstos.get(c.id)?.itens.length ?? 0) > 0))
    .map((c) => c.id);
}

/** As OS que esperam a conferência, no escopo de quem vê (o filtro da lista de OS e o contador). `null` = fila desligada */
export async function osPendentesConferencia(empresaId: string, quem: QuemVe): Promise<string[] | null> {
  const cfg = await configConferencia(empresaId);
  return cfg.ligada ? idsNaFila(empresaId, quem, "pendentes") : null;
}

export type SituacaoConferenciaOs = "pendente" | "conferida";
/**
 * A conferência de UMA OS (o aviso "Materiais a conferir" na aba Materiais da OS): a mesma regra da fila. `null` =
 * a fila está desligada, a OS não entra na fila (sem material e nada esperado) ou está fora do escopo de quem vê.
 */
export async function conferenciaDaOs(empresaId: string, quem: QuemVe, osId: string): Promise<{ situacao: SituacaoConferenciaOs; item: ItemFila } | null> {
  const cfg = await configConferencia(empresaId);
  if (!cfg.ligada) return null;
  for (const situacao of ["pendentes", "conferidas"] as const) {
    const [id] = await idsNaFila(empresaId, quem, situacao, undefined, osId);
    if (!id) continue;
    const item = (await montarItens(empresaId, [id], cfg.toleranciaPct)).get(id);
    return item ? { situacao: situacao === "pendentes" ? "pendente" : "conferida", item } : null;
  }
  return null;
}

/** Monta os itens; OS sem material e sem material esperado fica de fora do mapa */
async function montarItens(empresaId: string, osIds: string[], toleranciaPct: number): Promise<Map<string, ItemFila>> {
  const saida = new Map<string, ItemFila>();
  if (!osIds.length) return saida;
  const [ordens, materiais, previstos] = await Promise.all([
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
      select: { id: true, ordemServicoId: true, produtoId: true, descricao: true, unidade: true, quantidade: true, criadoPorId: true, corrigidoEm: true },
    }),
    previstoDasOs(empresaId, osIds, { soAtendidos: true }),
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

  for (const o of ordens) {
    const lancadas = porOs.get(o.id) ?? [];
    const modos = o.atividades.map((a) => modoMateriais(a.tipoOs));
    const tipoUsa = modos.some(mostraPassoMateriais);
    const previstosOs = previstos.get(o.id)?.itens ?? [];
    // Sem material: só entra quando era esperado (tipo Obrigatório, ou previsto pelo material do serviço)
    if (!lancadas.length && !materialEsperado(modos, previstosOs.length > 0)) continue;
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
        tipoUsa, previstos: previstosOs, saldos, toleranciaPct,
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
  if (!cfg.ligada) throw new ErroConferencia(409, "A conferência de materiais está desligada (Configurações › Preferências).");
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
