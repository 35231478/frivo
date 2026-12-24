/**
 * A26 — a CONVERSA DA OS (canal "OS" do CHAT-2), no banco: todos que tiveram atividade na OS e o escritório que vê a
 * OS, numa conversa só. Ninguém é adicionado à mão: quem ganha uma atividade na OS passa a participar.
 *  - liga/desliga e os dias até ficar só para leitura: Configuracao (Equipes › App do colaborador); padrão: ligada, 30 dias;
 *  - só leitura: com a OS cancelada, ou concluída há mais dos dias configurados (0 = nunca fecha);
 *  - a leitura de cada pessoa: conversa_leituras_canal (canal "OS", a conversa = a OS);
 *  - o aviso: lib/push/eventos.ts (notificarConversaOs).
 */
import { prisma } from "@/lib/prisma";
import { atividadesDoTecnico } from "@/lib/tecnico/escopo";
import { daConversaOs, nomeConversaOs, type ConversaDoApp } from "@/lib/chat/canais";
import {
  conversaOsSomenteLeitura, DIAS_LEITURA_PADRAO, MSG_CONVERSA_OS_DESLIGADA, MSG_CONVERSA_OS_FECHADA, MSG_FORA_DA_CONVERSA_OS, normalizarDiasLeitura,
} from "@/lib/os/continuidade";
import { gravarNaConversaOs, marcarLeituraCanal, mensagensDaConversa, type ModoMiniatura } from "@/lib/execucao/comentarios";
import type { ComentarioTela, DadosComentario, OrigemComentario } from "@/lib/tecnico/comentarios";

/** Quantas mensagens a conversa da OS traz (as mais recentes) e quantas conversas da OS a lista curta do app mostra */
export const LIMITE_MENSAGENS_CONVERSA_OS = 500;
export const LIMITE_LISTA_CONVERSAS_OS = 20;

export interface ConfigConversaOs { ativa: boolean; diasLeitura: number }

/** A configuração da empresa (sem a linha: o padrão de fábrica, ligada e 30 dias) */
export async function configConversaOs(empresaId: string): Promise<ConfigConversaOs> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { conversaOsAtiva: true, conversaOsDiasLeitura: true } });
  return { ativa: c?.conversaOsAtiva ?? true, diasLeitura: normalizarDiasLeitura(c?.conversaOsDiasLeitura ?? DIAS_LEITURA_PADRAO) };
}

/** O estado da conversa de uma OS: ligada na empresa e se ainda aceita mensagem */
export interface EstadoConversaOs { ativa: boolean; somenteLeitura: boolean; diasLeitura: number }

export async function estadoConversaOs(empresaId: string, osId: string, agora: Date = new Date()): Promise<(EstadoConversaOs & { osNumero: string }) | null> {
  const [os, cfg] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { numero: true, status: true, dataConclusao: true } }),
    configConversaOs(empresaId),
  ]);
  if (!os) return null;
  return { ativa: cfg.ativa, somenteLeitura: conversaOsSomenteLeitura(os, cfg.diasLeitura, agora), diasLeitura: cfg.diasLeitura, osNumero: os.numero };
}

/** A atividade (não cancelada, a mais recente) do técnico na OS: participa da conversa quem tem uma. Sem nenhuma: null. */
export async function atividadeDoTecnicoNaOs(empresaId: string, osId: string, tecnicoId: string | null): Promise<string | null> {
  if (!tecnicoId) return null;
  const a = await prisma.atividadeOs.findFirst({
    where: { AND: [{ empresaId, ordemServicoId: osId, status: { not: "CANCELADA" } }, atividadesDoTecnico(tecnicoId)] },
    orderBy: [{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }], select: { id: true },
  });
  return a?.id ?? null;
}

/** Ler a conversa da OS: a leitura de quem lê e o ✓✓ (a 1ª leitura de outra pessoa) das mensagens dos outros */
async function lerConversaOs(empresaId: string, osId: string, quemLe: string, agora: Date) {
  await marcarLeituraCanal(quemLe, osId, "OS", "", agora);
  await prisma.osComentario.updateMany({
    where: { AND: [{ empresaId }, daConversaOs(osId), { usuarioId: { not: quemLe }, lidaEm: null, criadoEm: { lte: agora } }] },
    data: { lidaEm: agora, lidaPorId: quemLe },
  });
}

export interface ConversaOsAberta { mensagens: ComentarioTela[]; estado: EstadoConversaOs; osNumero: string; nome: string }

/** As mensagens (mais antiga primeiro) e o estado; ler marca como lida. OS de outra empresa: null. */
async function abrir(empresaId: string, osId: string, usuarioId: string, agora: Date, op: { ate?: string | null; miniatura: ModoMiniatura }): Promise<ConversaOsAberta | null> {
  const e = await estadoConversaOs(empresaId, osId, agora);
  if (!e) return null;
  const { osNumero, ...estado } = e;
  await lerConversaOs(empresaId, osId, usuarioId, agora);
  const onde = daConversaOs(osId);
  const mensagens = await mensagensDaConversa(empresaId, onde, usuarioId, { limite: LIMITE_MENSAGENS_CONVERSA_OS, ate: op.ate, visivel: onde, miniatura: op.miniatura });
  return { mensagens, estado, osNumero, nome: nomeConversaOs(osNumero) };
}

type Recusa = { ok: false; status: number; erro: string };

/** O escritório abre a conversa da OS (a permissão e o escopo da OS foram conferidos na rota). Desligada: 403. */
export async function conversaOsEscritorio(empresaId: string, osId: string, usuarioId: string, agora: Date = new Date(), op: { ate?: string | null } = {}):
  Promise<{ ok: true; dados: ConversaOsAberta } | Recusa> {
  const cfg = await configConversaOs(empresaId);
  if (!cfg.ativa) return { ok: false, status: 403, erro: MSG_CONVERSA_OS_DESLIGADA };
  const r = await abrir(empresaId, osId, usuarioId, agora, { ate: op.ate, miniatura: "endereco" });
  return r ? { ok: true, dados: r } : { ok: false, status: 404, erro: "OS não encontrada. Atualize a página." };
}

/**
 * O técnico abre a conversa da OS no app: só quem tem atividade nela. Junto, a atividade dele por onde o app envia
 * (a fila do app é por atividade).
 */
export async function conversaOsApp(empresaId: string, usuarioId: string, tecnicoId: string | null, osId: string, agora: Date = new Date(), op: { ate?: string | null } = {}):
  Promise<{ ok: true; dados: ConversaOsAberta & { atividadeId: string } } | Recusa> {
  const cfg = await configConversaOs(empresaId);
  if (!cfg.ativa) return { ok: false, status: 403, erro: MSG_CONVERSA_OS_DESLIGADA };
  const atividadeId = await atividadeDoTecnicoNaOs(empresaId, osId, tecnicoId);
  if (!atividadeId) return { ok: false, status: 403, erro: MSG_FORA_DA_CONVERSA_OS };
  const r = await abrir(empresaId, osId, usuarioId, agora, { ate: op.ate, miniatura: "embutida" });
  return r ? { ok: true, dados: { ...r, atividadeId } } : { ok: false, status: 404, erro: "OS não encontrada. Atualize a página." };
}

/**
 * Escrever na conversa da OS: desligada (403), só leitura (409), e pelo app só quem tem atividade na OS (403). Pelo
 * escritório, a rota já conferiu a permissão e o escopo da OS. A mesma gravação reenviada não duplica (o clientId).
 */
export async function escreverNaConversaOs(a: { empresaId: string; usuarioId: string; origem: OrigemComentario; osId: string; tecnicoId?: string | null; atividadeId?: string | null; d: DadosComentario; agora?: Date }):
  Promise<{ ok: true; status: number; dados: { comentario: ComentarioTela } } | Recusa> {
  if (a.d.paraUsuarioId || a.d.setorId) return { ok: false, status: 400, erro: "A conversa da OS é de todos: sem destinatário." };
  const e = await estadoConversaOs(a.empresaId, a.osId, a.agora);
  if (!e) return { ok: false, status: 404, erro: "OS não encontrada. Atualize a página." };
  if (!e.ativa) return { ok: false, status: 403, erro: MSG_CONVERSA_OS_DESLIGADA };
  let atividadeId: string | null = null;
  if (a.origem === "APP") {
    atividadeId = await atividadeDoTecnicoNaOs(a.empresaId, a.osId, a.tecnicoId ?? null);
    if (!atividadeId) return { ok: false, status: 403, erro: MSG_FORA_DA_CONVERSA_OS };
    // a atividade de onde escreveu, se é dele nesta OS (senão, a dele mais recente)
    if (a.atividadeId && a.atividadeId !== atividadeId) {
      const dele = await prisma.atividadeOs.findFirst({ where: { AND: [{ id: a.atividadeId, empresaId: a.empresaId, ordemServicoId: a.osId }, atividadesDoTecnico(a.tecnicoId!)] }, select: { id: true } });
      if (dele) atividadeId = dele.id;
    }
  }
  // o reenvio de uma mensagem que já entrou passa (a fila do app repete), mesmo com a conversa já fechada
  const ja = await prisma.osComentario.findUnique({ where: { empresaId_clientId: { empresaId: a.empresaId, clientId: a.d.clientId } }, select: { id: true } });
  if (!ja && e.somenteLeitura) return { ok: false, status: 409, erro: MSG_CONVERSA_OS_FECHADA };
  return gravarNaConversaOs({ empresaId: a.empresaId, usuarioId: a.usuarioId, origem: a.origem, osId: a.osId, atividadeId, d: a.d });
}

/**
 * Pela fila do app: a OS vem da atividade de quem escreve (da empresa dele; sem atividade, 400). Quem participa da
 * conversa, se está ligada e se ainda aceita mensagem: escreverNaConversaOs.
 */
export async function escreverNaConversaOsPelaAtividade(ator: { empresaId: string; usuarioId: string; escopo: { tecnicoId: string | null } }, atividadeId: string | null, d: DadosComentario) {
  if (!atividadeId) return { ok: false as const, status: 400, erro: "A conversa da OS vai pela atividade." };
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId: ator.empresaId }, select: { ordemServicoId: true } });
  if (!a) return { ok: false as const, status: 404, erro: "Atividade não encontrada. Atualize a página." };
  return escreverNaConversaOs({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, origem: "APP", osId: a.ordemServicoId, tecnicoId: ator.escopo.tecnicoId, atividadeId, d });
}

/** Não lidas por OS, para quem lê: as mensagens dos outros depois da leitura dele (duas consultas para todas as OS) */
export async function naoLidasConversasOs(empresaId: string, quemLe: string, osIds: readonly string[]): Promise<Map<string, number>> {
  const conta = new Map<string, number>(osIds.map((o) => [o, 0]));
  if (!osIds.length) return conta;
  const leituras = await prisma.conversaLeituraCanal.findMany({
    where: { usuarioId: quemLe, conversaUsuarioId: { in: [...osIds] }, canal: "OS", setorId: "" }, select: { conversaUsuarioId: true, lidoEm: true },
  });
  const lido = new Map(leituras.map((l) => [l.conversaUsuarioId, l.lidoEm]));
  const g = await prisma.osComentario.groupBy({
    by: ["ordemServicoId"], _count: { _all: true },
    where: { empresaId, canal: "OS", usuarioId: { not: quemLe }, OR: osIds.map((id) => (lido.has(id) ? { ordemServicoId: id, criadoEm: { gt: lido.get(id)! } } : { ordemServicoId: id })) },
  });
  for (const x of g) if (x.ordemServicoId) conta.set(x.ordemServicoId, x._count._all);
  return conta;
}

/**
 * As conversas da OS na lista curta do app: as OS em que o técnico tem atividade, que já têm mensagem e ainda aceitam
 * mensagem (a mais recente primeiro). Desligada na empresa: nenhuma.
 */
export async function conversasOsDoApp(empresaId: string, usuarioId: string, tecnicoId: string | null, agora: Date = new Date()): Promise<ConversaDoApp[]> {
  if (!tecnicoId) return [];
  const cfg = await configConversaOs(empresaId);
  if (!cfg.ativa) return [];
  const grupos = await prisma.osComentario.groupBy({
    by: ["ordemServicoId"], _max: { criadoEm: true }, orderBy: { _max: { criadoEm: "desc" } }, take: LIMITE_LISTA_CONVERSAS_OS,
    where: { empresaId, canal: "OS", ordemServico: { atividades: { some: { AND: [atividadesDoTecnico(tecnicoId), { status: { not: "CANCELADA" } }] } } } },
  });
  const ids = grupos.map((g) => g.ordemServicoId).filter((x): x is string => !!x);
  if (!ids.length) return [];
  const [oss, naoLidas] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { empresaId, id: { in: ids } },
      select: {
        id: true, numero: true, status: true, dataConclusao: true,
        atividades: { where: { AND: [atividadesDoTecnico(tecnicoId), { status: { not: "CANCELADA" } }] }, orderBy: [{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }], take: 1, select: { id: true } },
      },
    }),
    naoLidasConversasOs(empresaId, usuarioId, ids),
  ]);
  const porId = new Map(oss.map((o) => [o.id, o]));
  return ids.flatMap((id) => {
    const os = porId.get(id);
    const atividadeId = os?.atividades[0]?.id;
    if (!os || !atividadeId || conversaOsSomenteLeitura(os, cfg.diasLeitura, agora)) return [];
    return [{ chave: `os:${os.id}` as const, nome: nomeConversaOs(os.numero), detalhe: "Equipes da OS", imagem: null, naoLidas: naoLidas.get(os.id) ?? 0, atividadeId }];
  });
}
