/**
 * CHAT-2 (PR A) — a conversa "Meu encarregado" no app: abrir (ler, ✓✓), a lista curta de conversas do técnico com as
 * não lidas de cada uma, e escrever (pela fila do app). A regra de quem vê mora em lib/chat/canais.ts; quem é líder de
 * quem, em lib/chat/encarregado-servidor.ts.
 */
import { prisma } from "@/lib/prisma";
import {
  autoresQueLeio, encarregadoDe, membroDaChave, MSG_FORA_DA_EQUIPE, MSG_SEM_ENCARREGADO, MSG_SETOR_NAO_ENCONTRADO, NOME_ENCARREGADO, setorDe,
  type AvisoTransferencia, type ChaveConversa, type ConversaDoApp,
} from "@/lib/chat/canais";
import { donosVisiveis, type PessoaDaEquipe } from "@/lib/chat/encarregado-servidor";
import { avisosDaConversa, lerConversaSetor, naoLidasDoTecnicoNosSetores, setorDaEmpresa, setoresComConversa, setoresDaEmpresa, type SetorResumo } from "@/lib/chat/setores-servidor";
import { LIMITE_MENSAGENS_PESSOA, naoLidasDoTecnico, osDoDiaDoTecnico } from "@/lib/chat/pessoas-servidor";
import { conversasOsDoApp } from "@/lib/chat/conversa-os-servidor";
import { osPadraoDaMensagem, type OsDoDia } from "@/lib/chat/regras";
import { gravarNoEncarregado, marcarLeituraCanal, marcarRespondidas, mensagensDaConversa, ondeTecnicoVe } from "@/lib/execucao/comentarios";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ComentarioTela, DadosComentario } from "@/lib/tecnico/comentarios";
import type { IdentidadeConversa } from "@/lib/chat/identidade";

export type { ConversaDoApp } from "@/lib/chat/canais";

/**
 * Não lidas por conversa do encarregado (por dono), para quem lê: as mensagens dos OUTROS depois da leitura dela.
 * Duas consultas para todas as conversas juntas (as leituras e as mensagens), sem uma por membro.
 */
export async function naoLidasEncarregado(empresaId: string, quemLe: string, donos: readonly string[]): Promise<Map<string, number>> {
  const conta = new Map<string, number>(donos.map((d) => [d, 0]));
  if (!donos.length) return conta;
  const leituras = await prisma.conversaLeituraCanal.findMany({
    where: { usuarioId: quemLe, conversaUsuarioId: { in: [...donos] }, canal: "ENCARREGADO", setorId: "" }, select: { conversaUsuarioId: true, lidoEm: true },
  });
  const lido = new Map(leituras.map((l) => [l.conversaUsuarioId, l.lidoEm]));
  const desde = donos.every((d) => lido.has(d)) ? new Date(Math.min(...donos.map((d) => lido.get(d)!.getTime()))) : null;
  const msgs = await prisma.osComentario.findMany({
    where: { AND: [{ empresaId }, encarregadoDe(donos), { usuarioId: { not: quemLe } }, ...(desde ? [{ criadoEm: { gt: desde } }] : [])] },
    select: { usuarioId: true, paraUsuarioId: true, criadoEm: true }, take: 5_000,
  });
  for (const m of msgs) {
    const dono = m.paraUsuarioId ?? m.usuarioId;
    const l = lido.get(dono);
    if (conta.has(dono) && (!l || m.criadoEm > l)) conta.set(dono, conta.get(dono)! + 1);
  }
  return conta;
}

/**
 * O contador da barra do app: QUANTAS CONVERSAS têm mensagem por ler — a principal, a do encarregado (ou cada membro da
 * equipe, para o líder) e cada setor. D5 (varredura do chat): um critério só, o mesmo do escritório (antes, somava as
 * mensagens). O número de mensagens fica no selo de cada conversa da lista.
 */
export async function naoLidasTotais(empresaId: string, usuarioId: string, tecnicoId: string, donos: readonly string[]): Promise<number> {
  const setores = (await setoresDaEmpresa(empresaId)).map((s) => s.id);
  const [principal, enc, set, daOs] = await Promise.all([
    naoLidasDoTecnico(empresaId, usuarioId, tecnicoId), naoLidasEncarregado(empresaId, usuarioId, donos), naoLidasDoTecnicoNosSetores(empresaId, usuarioId, setores),
    conversasOsDoApp(empresaId, usuarioId, tecnicoId),
  ]);
  const conversas = (m: Map<string, number>) => [...m.values()].filter((n) => n > 0).length;
  // A26: e cada conversa da OS com mensagem por ler
  return (principal > 0 ? 1 : 0) + conversas(enc) + conversas(set) + daOs.filter((c) => c.naoLidas > 0).length;
}

/** O maior avatar que vai na lista (o data URL já reduzido a ~256 px cabe); maior que isso, as iniciais */
export const AVATAR_MAX_LISTA = 60_000;

/** As fotos dos membros (só a lista as leva — o tempo real não lê avatar): uma consulta para a equipe toda */
async function avataresDaEquipe(empresaId: string, equipe: PessoaDaEquipe[]): Promise<Map<string, string>> {
  if (!equipe.length) return new Map();
  const us = await prisma.usuario.findMany({ where: { empresaId, id: { in: equipe.map((m) => m.usuarioId) }, avatar: { not: null } }, select: { id: true, avatar: true } });
  return new Map(us.flatMap((u) => (u.avatar && u.avatar.length <= AVATAR_MAX_LISTA ? [[u.id, u.avatar] as const] : [])));
}

/** A lista curta: a principal, "Meu encarregado" (se tem) e, para o líder, os membros. Sem nada além da principal: só ela. */
export async function conversasDoApp(empresaId: string, usuarioId: string, tecnicoId: string, principal: IdentidadeConversa,
  c: { encarregados: PessoaDaEquipe[]; equipe: PessoaDaEquipe[]; donos: string[] }): Promise<ConversaDoApp[]> {
  const [naoPrincipal, naoEnc, avatares, setores, comConversa, daOs] = await Promise.all([
    naoLidasDoTecnico(empresaId, usuarioId, tecnicoId), naoLidasEncarregado(empresaId, usuarioId, c.donos), avataresDaEquipe(empresaId, c.equipe),
    setoresDaEmpresa(empresaId), setoresComConversa(empresaId, usuarioId),
    // A26: as conversas das OS dele que já têm mensagem e ainda aceitam mensagem
    conversasOsDoApp(empresaId, usuarioId, tecnicoId),
  ]);
  // CHAT-2 (PR B): os setores ativos; o inativo só se ele tem conversa nele (fica só para leitura)
  const visiveis = setores.filter((s) => s.ativo || comConversa.has(s.id));
  const naoSetores = await naoLidasDoTecnicoNosSetores(empresaId, usuarioId, visiveis.map((s) => s.id));
  return [
    { chave: "principal", nome: principal.nome, detalhe: null, imagem: principal.imagem, naoLidas: naoPrincipal },
    ...visiveis.map((s) => ({ chave: `setor:${s.id}` as const, nome: s.nome, detalhe: s.ativo ? null : "Inativo", imagem: s.imagem, naoLidas: naoSetores.get(s.id) ?? 0, ...(!s.ativo && { somenteLeitura: true }) })),
    ...(c.encarregados.length ? [{ chave: "encarregado" as const, nome: NOME_ENCARREGADO, detalhe: c.encarregados.map((l) => l.nome).join(", "), imagem: null, naoLidas: naoEnc.get(usuarioId) ?? 0 }] : []),
    ...c.equipe.map((m) => ({ chave: `equipe:${m.usuarioId}` as const, nome: m.nome, detalhe: "Equipe", imagem: avatares.get(m.usuarioId) ?? null, naoLidas: naoEnc.get(m.usuarioId) ?? 0 })),
    ...daOs,
  ];
}

/** Ler a conversa do encarregado (dono): a leitura de quem lê, o ✓✓ do que os outros escreveram, responder é ler */
async function lerConversaEncarregado(empresaId: string, quemLe: string, dono: string, agora: Date) {
  const onde = encarregadoDe([dono]);
  await marcarRespondidas(empresaId, onde);
  await marcarLeituraCanal(quemLe, dono, "ENCARREGADO", "", agora);
  const semLeitura = await prisma.osComentario.findMany({ where: { AND: [{ empresaId }, onde, autoresQueLeio(quemLe, dono), { lidaEm: null, criadoEm: { lte: agora } }] }, select: { id: true } });
  if (semLeitura.length) await prisma.osComentario.updateMany({ where: { id: { in: semLeitura.map((m) => m.id) } }, data: { lidaEm: agora, lidaPorId: quemLe } });
}

export type ResultadoConversa = { ok: true; dados: { mensagens: ComentarioTela[]; osDoDia: OsDoDia[]; osPadrao: string | null } } | { ok: false; status: number; erro: string };

/**
 * A conversa do encarregado que esta pessoa pediu: a dela ("encarregado") ou a de um membro ("equipe:<usuário>", só o
 * líder dele). Ler marca como lida. O seletor de OS é o das OS do dia de quem escreve (a etiqueta da OS vale aqui também).
 */
export async function conversaEncarregado(empresaId: string, usuarioId: string, tecnicoId: string, chave: ChaveConversa,
  c: { encarregados: PessoaDaEquipe[]; equipe: PessoaDaEquipe[]; donos: string[] }, agora: Date = new Date(), op: { ate?: string | null } = {}): Promise<ResultadoConversa> {
  const membro = membroDaChave(chave);
  const dono = membro ?? usuarioId;
  if (membro ? !c.equipe.some((m) => m.usuarioId === membro) : !c.encarregados.length) {
    return { ok: false, status: 403, erro: membro ? MSG_FORA_DA_EQUIPE : MSG_SEM_ENCARREGADO };
  }
  await lerConversaEncarregado(empresaId, usuarioId, dono, agora);
  const [mensagens, osDoDia] = await Promise.all([
    mensagensDaConversa(empresaId, encarregadoDe([dono]), usuarioId, { limite: LIMITE_MENSAGENS_PESSOA, ate: op.ate, visivel: ondeTecnicoVe(usuarioId, tecnicoId, c.donos) }),
    osDoDiaDoTecnico(empresaId, tecnicoId, agora),
  ]);
  return { ok: true, dados: { mensagens, osDoDia, osPadrao: osPadraoDaMensagem({ osDoDia, mensagens, agora }) } };
}

/**
 * Escrever na conversa do encarregado (pela fila do app): o técnico na dele (só se tem encarregado) ou o líder na de um
 * membro (`paraUsuarioId`, só se lidera esse membro). Com OS: pela atividade de quem escreve (como na principal).
 */
export async function escreverNoEncarregado(ator: { empresaId: string; usuarioId: string; escopo: { tecnicoId: string | null } }, ctx: ContextoExecucao | null, d: DadosComentario):
  Promise<{ ok: true; status: number; dados: { comentario: ComentarioTela } } | { ok: false; status: number; erro: string }> {
  const c = await donosVisiveis(ator.empresaId, ator.usuarioId, ator.escopo.tecnicoId);
  const para = d.paraUsuarioId ?? null;
  if (para ? !c.equipe.some((m) => m.usuarioId === para) : !c.encarregados.length) {
    return { ok: false, status: 403, erro: para ? MSG_FORA_DA_EQUIPE : MSG_SEM_ENCARREGADO };
  }
  const dono = para ?? ator.usuarioId;
  const r = await gravarNoEncarregado({
    empresaId: ator.empresaId, usuarioId: ator.usuarioId, paraUsuarioId: para, d, osId: ctx?.atividade.ordemServico.id ?? null, atividadeId: ctx?.atividade.id ?? null,
    citavel: encarregadoDe([dono]),
  });
  if (r.ok) await lerConversaEncarregado(ator.empresaId, ator.usuarioId, dono, new Date());
  return r;
}

// ── O app: a conversa do técnico com um setor ────────────────────────────────────────────────────────────────────────

export type ResultadoConversaSetor = { ok: true; setor: SetorResumo; dados: { mensagens: ComentarioTela[]; osDoDia: OsDoDia[]; osPadrao: string | null; avisos: AvisoTransferencia[]; somenteLeitura: boolean } }
  | { ok: false; status: number; erro: string };

/**
 * A conversa do técnico com um setor (lê e marca como lida): as mensagens, os avisos de transferência (sem o motivo) e
 * as OS do dia dele (o seletor). Setor inativo: só leitura. `principal`: o nome da conversa principal (nos avisos).
 */
export async function conversaSetorApp(empresaId: string, usuarioId: string, tecnicoId: string, setorId: string, principal: string, agora: Date = new Date(), op: { ate?: string | null; donos?: readonly string[] } = {}):
  Promise<ResultadoConversaSetor> {
  const setor = await setorDaEmpresa(empresaId, setorId);
  if (!setor) return { ok: false, status: 404, erro: MSG_SETOR_NAO_ENCONTRADO };
  await lerConversaSetor(empresaId, usuarioId, usuarioId, setorId, agora);
  const [mensagens, osDoDia, avisos] = await Promise.all([
    mensagensDaConversa(empresaId, setorDe([setorId], [usuarioId]), usuarioId, { limite: LIMITE_MENSAGENS_PESSOA, ate: op.ate, visivel: ondeTecnicoVe(usuarioId, tecnicoId, op.donos ?? []) }),
    osDoDiaDoTecnico(empresaId, tecnicoId, agora),
    avisosDaConversa(empresaId, usuarioId, setorId, principal, false),
  ]);
  return { ok: true, setor, dados: { mensagens, osDoDia, osPadrao: osPadraoDaMensagem({ osDoDia, mensagens, agora }), avisos, somenteLeitura: !setor.ativo } };
}

