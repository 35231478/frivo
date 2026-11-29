/**
 * CHAT-2 (PR B) — os SETORES da conversa, no SERVIDOR: quais existem, quem atende, as não lidas por conversa, ler,
 * escrever (com a checagem de quem pode e de setor ativo) e transferir. A regra de quem vê mora em lib/chat/canais.ts.
 *
 *  - Cada técnico tem uma conversa com cada setor (a fila do setor). Quem atende vê a de todos os técnicos naquele
 *    setor; o técnico vê só as dele; o admin vê tudo (adminVeTodosOsCanais). O líder e o resto do escritório não veem.
 *  - Setor inativo: a conversa fica só para leitura (ninguém escreve; nada se apaga).
 *  - Transferir: registra de onde, para onde, quem, o motivo e quando. As mensagens antigas ficam onde estão; o aviso
 *    aparece nas duas conversas ("Conversa passada para o Financeiro").
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  autoresQueLeio, MSG_NAO_ATENDE, MSG_SETOR_INATIVO, MSG_SETOR_NAO_ENCONTRADO, setorDe, type AvisoTransferencia, type Canal,
} from "@/lib/chat/canais";
import type { DadosSetores, SetorConfig } from "@/lib/chat/setores";
import { gravarNoSetor, marcarLeituraCanal, marcarRespondidas } from "@/lib/execucao/comentarios";
import { atendentesDoSetor, identidadeDoSetor, setorDaEmpresa, setoresDaEmpresa, setoresQueAtende, urlImagemSetor, type SetorResumo } from "@/lib/chat/setores-dados";
export { atendentesDoSetor, identidadeDoSetor, setorDaEmpresa, setoresDaEmpresa, setoresQueAtende, urlImagemSetor, type SetorResumo };
import type { ComentarioTela, DadosComentario } from "@/lib/tecnico/comentarios";

// ── Não lidas (uma consulta de leituras + uma de mensagens, para todas as conversas juntas) ──────────────────────────

/** Uma conversa de canal: a do técnico `dono` no `setorId` ("" no encarregado) */
export interface ConversaCanal { dono: string; setorId: string }
const chave = (c: ConversaCanal) => `${c.dono}|${c.setorId}`;

/**
 * Não lidas por conversa de canal, para quem lê. `contar`: "outros" (o técnico conta o que os outros escreveram) ou
 * "dono" (quem atende conta o que o técnico escreveu). Duas consultas para todas as conversas, sem uma por conversa.
 */
export async function naoLidasCanal(empresaId: string, quemLe: string, canal: Exclude<Canal, "PRINCIPAL">, conversas: readonly ConversaCanal[], contar: "outros" | "dono"):
  Promise<Map<string, number>> {
  const conta = new Map<string, number>(conversas.map((c) => [chave(c), 0]));
  if (!conversas.length) return conta;
  const donos = [...new Set(conversas.map((c) => c.dono))];
  const setores = [...new Set(conversas.map((c) => c.setorId))];
  const leituras = await prisma.conversaLeituraCanal.findMany({
    where: { usuarioId: quemLe, canal, conversaUsuarioId: { in: donos }, setorId: { in: setores } }, select: { conversaUsuarioId: true, setorId: true, lidoEm: true },
  });
  const lido = new Map(leituras.map((l) => [chave({ dono: l.conversaUsuarioId, setorId: l.setorId }), l.lidoEm]));
  const desde = conversas.every((c) => lido.has(chave(c))) ? new Date(Math.min(...conversas.map((c) => lido.get(chave(c))!.getTime()))) : null;
  const onde: Prisma.OsComentarioWhereInput = canal === "SETOR"
    ? setorDe(setores, donos)
    : { canal: "ENCARREGADO", OR: [{ paraUsuarioId: { in: donos } }, { paraUsuarioId: null, usuarioId: { in: donos } }] };
  const msgs = await prisma.osComentario.findMany({
    where: { AND: [{ empresaId }, onde, { usuarioId: { not: quemLe } }, ...(desde ? [{ criadoEm: { gt: desde } }] : [])] },
    // as mais novas primeiro: com o teto, o que fica de fora é o mais antigo (antes, um recorte qualquer)
    select: { usuarioId: true, paraUsuarioId: true, setorId: true, criadoEm: true }, orderBy: { criadoEm: "desc" }, take: 5_000,
  });
  for (const m of msgs) {
    const dono = m.paraUsuarioId ?? m.usuarioId;
    if (contar === "dono" && m.usuarioId !== dono) continue;
    const k = chave({ dono, setorId: canal === "SETOR" ? m.setorId ?? "" : "" });
    const l = lido.get(k);
    if (conta.has(k) && (!l || m.criadoEm > l)) conta.set(k, conta.get(k)! + 1);
  }
  return conta;
}

/** As não lidas do técnico em cada setor (a lista curta do app e a barra) */
export async function naoLidasDoTecnicoNosSetores(empresaId: string, usuarioId: string, setorIds: readonly string[]): Promise<Map<string, number>> {
  const m = await naoLidasCanal(empresaId, usuarioId, "SETOR", setorIds.map((setorId) => ({ dono: usuarioId, setorId })), "outros");
  return new Map(setorIds.map((s) => [s, m.get(`${usuarioId}|${s}`) ?? 0]));
}

/** Os setores em que o técnico já tem conversa (o inativo só aparece no app se ele tem o que ler nele) */
export async function setoresComConversa(empresaId: string, usuarioId: string): Promise<Set<string>> {
  const g = await prisma.osComentario.groupBy({ by: ["setorId"], where: { AND: [{ empresaId }, setorDe(null, [usuarioId])] } });
  return new Set(g.map((x) => x.setorId).filter((x): x is string => !!x));
}

// ── Ler, escrever ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Ler a conversa de setor do técnico `dono`: a leitura de quem lê, o ✓✓ do que os outros escreveram, responder é ler */
export async function lerConversaSetor(empresaId: string, quemLe: string, dono: string, setorId: string, agora: Date) {
  const onde = setorDe([setorId], [dono]);
  await marcarRespondidas(empresaId, onde);
  await marcarLeituraCanal(quemLe, dono, "SETOR", setorId, agora);
  const semLeitura = await prisma.osComentario.findMany({ where: { AND: [{ empresaId }, onde, autoresQueLeio(quemLe, dono), { lidaEm: null, criadoEm: { lte: agora } }] }, select: { id: true } });
  if (semLeitura.length) await prisma.osComentario.updateMany({ where: { id: { in: semLeitura.map((m) => m.id) } }, data: { lidaEm: agora, lidaPorId: quemLe } });
}

type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };

/**
 * Escrever numa conversa de setor. Pelo app: o técnico, na conversa dele. Pelo escritório: quem atende o setor (ou o
 * admin), na conversa do técnico `paraUsuarioId`. Setor inativo: recusado (só leitura).
 */
export async function escreverNoSetor(a: {
  empresaId: string; usuarioId: string; origem: "APP" | "ESCRITORIO"; setorId: string; paraUsuarioId: string | null;
  osId: string | null; atividadeId: string | null; d: DadosComentario; role?: string | null;
}): Promise<Resultado<{ comentario: ComentarioTela }>> {
  const setor = await setorDaEmpresa(a.empresaId, a.setorId);
  if (!setor) return { ok: false, status: 404, erro: MSG_SETOR_NAO_ENCONTRADO };
  if (!setor.ativo) return { ok: false, status: 409, erro: MSG_SETOR_INATIVO };
  if (a.origem === "ESCRITORIO" && !(await setoresQueAtende({ id: a.usuarioId, empresaId: a.empresaId, role: a.role })).includes(a.setorId)) {
    return { ok: false, status: 403, erro: MSG_NAO_ATENDE };
  }
  const dono = a.origem === "APP" ? a.usuarioId : a.paraUsuarioId!;
  const r = await gravarNoSetor({
    empresaId: a.empresaId, usuarioId: a.usuarioId, origem: a.origem, paraUsuarioId: a.origem === "APP" ? null : dono, setorId: a.setorId,
    osId: a.osId, atividadeId: a.atividadeId, d: a.d, citavel: setorDe([a.setorId], [dono]),
  });
  if (r.ok) await lerConversaSetor(a.empresaId, a.usuarioId, dono, a.setorId, new Date());
  return r;
}

// ── Transferir ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Um lado de uma transferência: a conversa principal (`setorId` nulo) ou um setor */
export interface LadoTransferencia { setorId: string | null }
export const MSG_MESMA_CONVERSA = "A conversa já está neste destino.";
export const MOTIVO_MAX = 200;


const nomeDoLado = (setorId: string | null, setores: SetorResumo[], principal: string) => (setorId ? setores.find((s) => s.id === setorId)?.nome ?? "Setor" : principal);

/** Os avisos de transferência que tocam esta conversa do técnico (de ou para ela), mais recentes por último */
export async function avisosDaConversa(empresaId: string, dono: string, setorId: string | null, principal: string, comMotivo: boolean): Promise<AvisoTransferencia[]> {
  const deste = setorId ? { canal: "SETOR", setorId } : { canal: "PRINCIPAL", setorId: null };
  const [ts, setores] = await Promise.all([
    prisma.conversaTransferencia.findMany({
      where: { empresaId, conversaUsuarioId: dono, OR: [{ deCanal: deste.canal, deSetorId: deste.setorId }, { paraCanal: deste.canal, paraSetorId: deste.setorId }] },
      // os 100 MAIS NOVOS (antes, os 100 mais antigos: a partir da 101ª transferência, as novas nunca apareciam)
      orderBy: { criadoEm: "desc" }, take: 100,
    }),
    setoresDaEmpresa(empresaId),
  ]);
  return ts.reverse().map((t) => ({
    id: t.id, criadoEm: t.criadoEm.toISOString(), de: nomeDoLado(t.deSetorId, setores, principal), para: nomeDoLado(t.paraSetorId, setores, principal),
    por: t.porNome, motivo: comMotivo ? t.motivo : null, destino: t.paraSetorId ? `setor:${t.paraSetorId}` : "principal",
  }));
}

/**
 * Passar a conversa de um técnico de um canal para outro (a principal ou um setor). Quem passa precisa ver a de origem
 * (a principal: "Conversas › Enviar"; um setor: atender ou ser admin — `podeOrigem` vem da rota). O destino é a
 * principal ou um setor ATIVO, diferente da origem. Registra e devolve o aviso.
 */
/** D6: a mesma transferência repetida dentro deste tempo é a mesma (clique duplo, reenvio com a rede lenta) */
export const JANELA_TRANSFERENCIA_REPETIDA_MS = 60_000;

export async function transferirConversa(a: {
  empresaId: string; usuarioId: string; role?: string | null; dono: string; de: LadoTransferencia; para: LadoTransferencia; motivo?: string | null;
}): Promise<Resultado<{ aviso: AvisoTransferencia }>> {
  if ((a.de.setorId ?? null) === (a.para.setorId ?? null)) return { ok: false, status: 400, erro: MSG_MESMA_CONVERSA };
  const setores = await setoresDaEmpresa(a.empresaId);
  if (a.de.setorId) {
    if (!setores.some((s) => s.id === a.de.setorId)) return { ok: false, status: 404, erro: MSG_SETOR_NAO_ENCONTRADO };
    if (!(await setoresQueAtende({ id: a.usuarioId, empresaId: a.empresaId, role: a.role })).includes(a.de.setorId)) return { ok: false, status: 403, erro: MSG_NAO_ATENDE };
  }
  if (a.para.setorId) {
    const s = setores.find((x) => x.id === a.para.setorId);
    if (!s) return { ok: false, status: 404, erro: MSG_SETOR_NAO_ENCONTRADO };
    if (!s.ativo) return { ok: false, status: 409, erro: MSG_SETOR_INATIVO };
  }
  const motivo = (a.motivo ?? "").replace(/\s+/g, " ").trim().slice(0, MOTIVO_MAX) || null;
  const por = await prisma.usuario.findFirst({ where: { id: a.usuarioId, empresaId: a.empresaId }, select: { nome: true } });
  const lados = { deCanal: a.de.setorId ? "SETOR" : "PRINCIPAL", deSetorId: a.de.setorId ?? null, paraCanal: a.para.setorId ? "SETOR" : "PRINCIPAL", paraSetorId: a.para.setorId ?? null };
  // Decisão D6 (varredura do chat): idempotente — o clique duplo (ou o reenvio com a rede lenta) grava UMA transferência.
  // A mesma transferência (mesmos lados, mesma pessoa) nos últimos segundos devolve a que já existe. A trava por
  // conversa (o padrão da numeração) faz dois pedidos ao mesmo tempo esperarem um pelo outro.
  const { t, nova } = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`transferencia:${a.empresaId}:${a.dono}`}))`;
    const igual = await tx.conversaTransferencia.findFirst({
      where: { empresaId: a.empresaId, conversaUsuarioId: a.dono, ...lados, porUsuarioId: a.usuarioId, criadoEm: { gte: new Date(Date.now() - JANELA_TRANSFERENCIA_REPETIDA_MS) } },
      orderBy: { criadoEm: "desc" },
    });
    if (igual) return { t: igual, nova: false };
    return { t: await tx.conversaTransferencia.create({ data: { empresaId: a.empresaId, conversaUsuarioId: a.dono, ...lados, porUsuarioId: a.usuarioId, porNome: por?.nome ?? "Escritório", motivo } }), nova: true };
  });
  return { ok: true, status: nova ? 201 : 200, dados: { aviso: {
    id: t.id, criadoEm: t.criadoEm.toISOString(), de: nomeDoLado(t.deSetorId, setores, "Escritório"), para: nomeDoLado(t.paraSetorId, setores, "Escritório"),
    por: t.porNome, motivo: t.motivo, destino: t.paraSetorId ? `setor:${t.paraSetorId}` : "principal",
  } } };
}

// ── Configurações (Equipes › App do colaborador › Conversas) ────────────────────────────────────────────────────────

/** Os setores (com quem atende) e as pessoas do escritório que podem atender — o que a tela de Configurações mostra */
export async function configuracaoDosSetores(empresaId: string): Promise<{ setores: SetorConfig[]; pessoas: { id: string; nome: string }[] }> {
  const [setores, atendentes, pessoas] = await Promise.all([
    setoresDaEmpresa(empresaId),
    prisma.conversaSetorAtendente.findMany({ where: { setor: { empresaId } }, select: { setorId: true, usuarioId: true } }),
    prisma.usuario.findMany({ where: { empresaId, ativo: true, role: { not: "TECNICO" } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return {
    setores: setores.map((s) => ({ id: s.id, nome: s.nome, ativo: s.ativo, imagem: s.imagem, atendentes: atendentes.filter((a) => a.setorId === s.id).map((a) => a.usuarioId) })),
    pessoas,
  };
}

export const MSG_ATENDENTE_INVALIDO = "Quem atende precisa ser uma pessoa ativa do escritório.";
export const MSG_SETOR_NOME_REPETIDO = "Já existe um setor com este nome. Atualize a página e confira a lista.";

/**
 * Salva a lista de setores (a ordem é a da lista). Setor nunca se apaga: o que não vier fica como está; inativar é
 * desmarcar "Ativo". Quem atende é trocado pela lista enviada. Devolve o erro (ou null).
 */
export async function salvarSetores(empresaId: string, d: DadosSetores): Promise<string | null> {
  const todos = await prisma.conversaSetor.findMany({ where: { empresaId }, select: { id: true, nome: true } });
  const existentes = new Set(todos.map((s) => s.id));
  if (d.setores.some((s) => s.id && !existentes.has(s.id))) return MSG_SETOR_NAO_ENCONTRADO;
  // Varredura do chat: o nome não repete nem com um setor que já existe e não veio nesta gravação (salvar duas vezes
  // seguidas, ou duas pessoas ao mesmo tempo, criava dois "Financeiro")
  const nomes = [...todos.filter((s) => !d.setores.some((x) => x.id === s.id)).map((s) => s.nome), ...d.setores.map((s) => s.nome)].map((n) => n.trim().toLowerCase());
  if (new Set(nomes).size !== nomes.length) return MSG_SETOR_NOME_REPETIDO;
  const pedidos = [...new Set(d.setores.flatMap((s) => s.atendentes))];
  const validos = new Set((await prisma.usuario.findMany({ where: { empresaId, ativo: true, role: { not: "TECNICO" }, id: { in: pedidos } }, select: { id: true } })).map((u) => u.id));
  if (pedidos.some((u) => !validos.has(u))) return MSG_ATENDENTE_INVALIDO;
  await prisma.$transaction(async (tx) => {
    for (const [ordem, s] of d.setores.entries()) {
      const dados = { nome: s.nome, ativo: s.ativo, ordem, ...(s.imagem !== undefined && { imagem: s.imagem }) };
      const id = s.id
        ? (await tx.conversaSetor.update({ where: { id: s.id }, data: dados, select: { id: true } })).id
        : (await tx.conversaSetor.create({ data: { empresaId, ...dados }, select: { id: true } })).id;
      await tx.conversaSetorAtendente.deleteMany({ where: { setorId: id } });
      if (s.atendentes.length) await tx.conversaSetorAtendente.createMany({ data: [...new Set(s.atendentes)].map((usuarioId) => ({ setorId: id, usuarioId })) });
    }
  });
  return null;
}

/** A imagem de um setor (a rota pública; o tipo sai dos bytes lá) */
export async function imagemDoSetor(setorId: string): Promise<string | null> {
  return (await prisma.conversaSetor.findUnique({ where: { id: setorId }, select: { imagem: true } }))?.imagem ?? null;
}
