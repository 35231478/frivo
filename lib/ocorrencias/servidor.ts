/**
 * A34 — OCORRÊNCIAS no servidor: abrir (sozinha ou à mão), o ciclo, as ações do escritório e a lista do painel.
 *
 * Abre sozinha (ganchos idempotentes, chamados depois de qualquer mudança da OS, em lib/os/sincronizar-status):
 *  - o técnico CONCLUIU a visita com o equipamento em Atenção ou Parado: abre "Equipamento em atenção/parado"; se já
 *    há uma aberta daquele equipamento, a visita entra no histórico dela (sem duplicar);
 *  - a visita foi encerrada como "Não concluída" (impedimento): abre "Impedimento em campo".
 * Visita concluída antes de a empresa ligar (Configurações › Ocorrências) não abre nada (nada retroativo).
 *
 * Fecha sozinha: a corretiva conclui com o equipamento em Normal = resolvida. Uma visita depois, com o equipamento em
 * Normal = "Resolvida? Confirmar". O impedimento resolve quando a mesma atividade é concluída.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import {
  GRAVIDADE_DO_TIPO, ROTULO_ETAPA, ROTULO_ORIGEM, ROTULO_TIPO, TIPOS_DO_EQUIPAMENTO, descricaoDaVisita, diasEntre, ehReincidencia, etapaAberta,
  etapaDa, textoDaVisita, tipoDaSituacao, type EtapaOcorrencia, type EventoOcorrencia, type OrigemOcorrencia, type TipoOcorrencia, abaDoTipo,
} from "@/lib/ocorrencias/regras";
import {
  configOcorrencias, pessoasDaEmpresa, quemTrata, regrasDaEmpresa, type ConfigOcorrenciasServidor, type PessoaDaEmpresa,
} from "@/lib/ocorrencias/quem-trata-server";

type Db = Prisma.TransactionClient | typeof prisma;

export class ErroOcorrencias extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const diaDe = (d: Date) => new Date(`${chaveDiaBR(d)}T00:00:00Z`);
const ehDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Um passo que não pode derrubar quem chamou (a conclusão da OS, o portal, o WhatsApp): só fica no log */
export async function semDerrubarOcorrencias<T>(onde: string, fn: () => Promise<T>): Promise<T | null> {
  try { return await fn(); } catch (e) { console.error(`[ocorrências] ${onde}`, e); return null; }
}

export async function registrarEvento(db: Db, e: {
  empresaId: string; ocorrenciaId: string; tipo: EventoOcorrencia; texto: string; situacaoEquipamento?: string | null;
  ordemServicoId?: string | null; atividadeId?: string | null; usuarioId?: string | null;
}) {
  await db.ocorrenciaEvento.create({
    data: {
      empresaId: e.empresaId, ocorrenciaId: e.ocorrenciaId, tipo: e.tipo, texto: e.texto.slice(0, 2000), situacaoEquipamento: e.situacaoEquipamento ?? null,
      ordemServicoId: e.ordemServicoId ?? null, atividadeId: e.atividadeId ?? null, usuarioId: e.usuarioId ?? null,
    },
  });
}

/* ───────── a etapa das linhas do banco ───────── */

export const SELECT_LIGACOES = {
  situacao: true, dispensadaEm: true, confirmarEm: true,
  orcamento: { select: { id: true, codigo: true, status: true, osGerada: { select: { id: true, numero: true, status: true } } } },
  osCorretiva: { select: { id: true, numero: true, status: true } },
} satisfies Prisma.PmocOcorrenciaSelect;

type ComLigacoes = Prisma.PmocOcorrenciaGetPayload<{ select: typeof SELECT_LIGACOES }>;

/** A corretiva: a gerada da ocorrência ou a OS que nasceu do orçamento dela */
export const corretivaDa = (o: Pick<ComLigacoes, "osCorretiva" | "orcamento">) => o.osCorretiva ?? o.orcamento?.osGerada ?? null;

export const etapaDaLinha = (o: ComLigacoes): EtapaOcorrencia =>
  etapaDa({ situacao: o.situacao, dispensadaEm: o.dispensadaEm, confirmarEm: o.confirmarEm, orcamento: o.orcamento, corretiva: corretivaDa(o) });

/** O que abre e trata (fora do PMOC): tipo gravado, ativa */
const DO_A34 = { tipo: { not: null }, ativo: true } satisfies Prisma.PmocOcorrenciaWhereInput;
/** Aberta: nem resolvida nem dispensada */
export const ABERTA = { ...DO_A34, situacao: { not: "RESOLVIDA" }, dispensadaEm: null } satisfies Prisma.PmocOcorrenciaWhereInput;

interface Contexto { config: ConfigOcorrenciasServidor; regras: Awaited<ReturnType<typeof regrasDaEmpresa>>; pessoas: PessoaDaEmpresa[] }
async function contexto(empresaId: string): Promise<Contexto> {
  const [config, regras, pessoas] = await Promise.all([configOcorrencias(empresaId), regrasDaEmpresa(empresaId), pessoasDaEmpresa(empresaId)]);
  return { config, regras, pessoas };
}

/**
 * Regrava a etapa (e, quando ela muda, quem trata) das ocorrências: depois de cada ação, no painel e na rotina diária.
 * A etapa muda também por fora (o orçamento foi enviado, aprovado ou recusado; a corretiva foi agendada): é aqui que
 * a gravada alcança. Devolve quantas mudaram.
 */
export async function atualizarEtapas(empresaId: string, o: { ids?: string[]; usuarioId?: string | null; ctx?: Contexto; agora?: Date } = {}): Promise<number> {
  const agora = o.agora ?? new Date();
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...DO_A34, ...(o.ids ? { id: { in: o.ids } } : { OR: [{ etapa: null }, { etapa: { notIn: ["RESOLVIDA", "DISPENSADA"] } }] }) },
    select: { id: true, tipo: true, etapa: true, clienteId: true, escalonadaEm: true, atividade: { select: { tecnicoId: true } }, ...SELECT_LIGACOES },
  });
  let ctx = o.ctx;
  let mudaram = 0;
  for (const l of linhas) {
    const etapa = etapaDaLinha(l);
    if (etapa === l.etapa) continue;
    ctx ??= await contexto(empresaId);
    const tipo = l.tipo as TipoOcorrencia;
    const r = await quemTrata({ empresaId, tipo, tecnicoId: l.atividade?.tecnicoId ?? null, clienteId: l.clienteId }, ctx.regras[tipo], { etapa, escalonada: !!l.escalonadaEm }, ctx.pessoas);
    const { count } = await prisma.pmocOcorrencia.updateMany({ where: { id: l.id, etapa: l.etapa }, data: { etapa, etapaEm: agora, responsaveis: r.usuarios } });
    if (!count) continue;
    mudaram++;
    // a primeira gravação (etapa vazia) não é mudança para o histórico
    if (l.etapa) await registrarEvento(prisma, { empresaId, ocorrenciaId: l.id, tipo: "ETAPA", texto: `${ROTULO_ETAPA[l.etapa as EtapaOcorrencia] ?? l.etapa} → ${ROTULO_ETAPA[etapa]}`, usuarioId: o.usuarioId ?? null });
  }
  return mudaram;
}

/* ───────── abrir ───────── */

export interface DadosAbrir {
  empresaId: string;
  tipo: TipoOcorrencia;
  origem: OrigemOcorrencia;
  descricao: string;
  gravidade?: string;
  clienteId: string;
  unidadeId?: string | null;
  equipamentoId?: string | null;
  ordemServicoId?: string | null;
  atividadeId?: string | null;
  /** O técnico que atendeu (o Encarregado é o líder dele; com a comissão ligada, é quem indicou) */
  tecnicoId?: string | null;
  usuarioId?: string | null;
  /** O que abriu sozinha: abrir de novo devolve a mesma */
  chaveOrigem?: string | null;
  situacaoEquipamento?: string | null;
  /** O texto do evento de abertura (sem: a origem e a descrição) */
  textoEvento?: string;
}

/** A anterior resolvida que esta repete (mesmo equipamento; sem equipamento, mesmo tipo e local) dentro da janela */
async function reincidenteDe(d: DadosAbrir, dias: number, agora: Date): Promise<string | null> {
  if (dias <= 0) return null;
  const onde: Prisma.PmocOcorrenciaWhereInput = d.equipamentoId
    ? { equipamentoId: d.equipamentoId }
    : { tipo: d.tipo, clienteId: d.clienteId, unidadeId: d.unidadeId ?? null, equipamentoId: null };
  const ant = await prisma.pmocOcorrencia.findFirst({
    where: { empresaId: d.empresaId, ...DO_A34, situacao: "RESOLVIDA", ...onde }, orderBy: { resolvidaEm: "desc" }, select: { id: true, resolvidaEm: true },
  });
  return ant && ehReincidencia(ant.resolvidaEm, agora, dias) ? ant.id : null;
}

/**
 * Abre a ocorrência (já com quem trata) e registra a abertura; avisa quem trata (push, se a regra do tipo manda). Com
 * `chaveOrigem` repetida, devolve a que já existe (`criada: false`).
 */
export async function abrirOcorrencia(d: DadosAbrir, o: { db?: Db; ctx?: Contexto; agora?: Date; avisar?: boolean } = {}): Promise<{ id: string; criada: boolean }> {
  const agora = o.agora ?? new Date();
  const db = o.db ?? prisma;
  if (d.chaveOrigem) {
    const ja = await db.pmocOcorrencia.findUnique({ where: { chaveOrigem: d.chaveOrigem }, select: { id: true } });
    if (ja) return { id: ja.id, criada: false };
  }
  const ctx = o.ctx ?? (await contexto(d.empresaId));
  const r = await quemTrata({ empresaId: d.empresaId, tipo: d.tipo, tecnicoId: d.tecnicoId ?? null, clienteId: d.clienteId }, ctx.regras[d.tipo], { etapa: "A_ORCAR", escalonada: false }, ctx.pessoas);
  const indicou = d.origem === "SITUACAO" || d.origem === "TECNICO" || d.origem === "IMPEDIMENTO";
  let criada: { id: string };
  try {
    criada = await db.pmocOcorrencia.create({
      data: {
        empresaId: d.empresaId, pmocId: null, tipo: d.tipo, origem: d.origem, descricao: d.descricao.trim().slice(0, 4000), gravidade: d.gravidade ?? GRAVIDADE_DO_TIPO[d.tipo],
        situacao: "ABERTA", data: diaDe(agora), clienteId: d.clienteId, unidadeId: d.unidadeId ?? null, equipamentoId: d.equipamentoId ?? null,
        ordemServicoId: d.ordemServicoId ?? null, atividadeId: d.atividadeId ?? null, criadoPorId: d.usuarioId ?? null,
        etapa: "A_ORCAR", etapaEm: agora, responsaveis: r.usuarios, chaveOrigem: d.chaveOrigem ?? null,
        reincidenteDeId: await reincidenteDe(d, ctx.config.reincidenciaDias, agora),
        indicadaPorTecnicoId: indicou ? d.tecnicoId ?? null : null,
      },
      select: { id: true },
    });
  } catch (e) {
    if (!ehDuplicado(e) || !d.chaveOrigem) throw e;
    const ja = await prisma.pmocOcorrencia.findUnique({ where: { chaveOrigem: d.chaveOrigem }, select: { id: true } });
    if (!ja) throw e;
    return { id: ja.id, criada: false };
  }
  await registrarEvento(db, {
    empresaId: d.empresaId, ocorrenciaId: criada.id, tipo: "ABERTA", texto: d.textoEvento ?? `${ROTULO_ORIGEM[d.origem]}: ${d.descricao.trim()}`,
    situacaoEquipamento: d.situacaoEquipamento ?? null, ordemServicoId: d.ordemServicoId ?? null, atividadeId: d.atividadeId ?? null, usuarioId: d.usuarioId ?? null,
  });
  // Dentro de uma transação de quem chama (avisar: false), quem chama avisa depois de gravar
  if (o.avisar !== false) await avisarSeManda(d.empresaId, [criada.id], ctx);
  return { id: criada.id, criada: true };
}

/** O push da abertura a quem trata, se a regra do tipo manda (depois de gravada) */
async function avisarSeManda(empresaId: string, ids: string[], ctx: Contexto) {
  if (!ids.length) return;
  const linhas = await prisma.pmocOcorrencia.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, tipo: true } });
  const { avisarAbertura } = await import("@/lib/ocorrencias/avisos-server");
  for (const l of linhas) if (ctx.regras[l.tipo as TipoOcorrencia]?.avisoPush) avisarAbertura(l.id);
}

/** Resolve (o texto vai na resolução e no histórico) */
async function resolver(db: Db, o: { id: string; empresaId: string }, texto: string, e: { usuarioId?: string | null; ordemServicoId?: string | null; atividadeId?: string | null; situacaoEquipamento?: string | null }, agora: Date) {
  const { count } = await db.pmocOcorrencia.updateMany({
    where: { id: o.id, situacao: { not: "RESOLVIDA" }, dispensadaEm: null },
    data: { situacao: "RESOLVIDA", resolvidaEm: diaDe(agora), resolucao: texto, resolvidaPorId: e.usuarioId ?? null, confirmarEm: null, confirmarOsId: null, etapa: "RESOLVIDA", etapaEm: agora },
  });
  if (count) await registrarEvento(db, { empresaId: o.empresaId, ocorrenciaId: o.id, tipo: "RESOLVIDA", texto, ...e });
  return count > 0;
}

/* ───────── o gancho da OS ───────── */

/**
 * Depois de qualquer mudança da OS (lib/os/sincronizar-status): abre, acrescenta ao histórico, resolve ou pede a
 * confirmação, pela situação de cada equipamento nas visitas CONCLUÍDAS; abre o impedimento da visita "Não concluída";
 * e regrava a etapa das ocorrências ligadas a esta OS (a corretiva agendada, concluída ou cancelada). Idempotente: cada
 * visita entra uma vez por equipamento; serializado por OS.
 */
export async function sincronizarOcorrenciasDaOs(osId: string, empresaId: string, usuarioId: string | null = null, agora = new Date()): Promise<void> {
  const [config, os] = await Promise.all([configOcorrencias(empresaId), prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      id: true, numero: true, status: true, clienteId: true, unidadeId: true, orcamentoOrigemId: true,
      atividades: {
        where: { status: "CONCLUIDA" }, orderBy: { concluidaEm: "asc" },
        select: { id: true, tecnicoId: true, concluidaEm: true, equipamentos: { select: { equipamentoId: true, situacao: true, necessidade: true, observacao: true, equipamento: { select: { unidadeId: true } } } } },
      },
    },
  })]);
  if (!config.ligadas || !os) return;
  const [pausas, ligadas] = await Promise.all([
    prisma.atividadePausa.findMany({
      where: { empresaId, naoConcluida: true, atividade: { ordemServicoId: os.id }, fim: { gte: config.ligadasEm } },
      select: { id: true, motivo: true, observacao: true, atividadeId: true, atividade: { select: { tecnicoId: true } } },
    }),
    // As ligadas a esta OS: a corretiva (gerada ou do orçamento) e as abertas nela
    prisma.pmocOcorrencia.findMany({
      where: { empresaId, ...DO_A34, OR: [{ osCorretivaId: os.id }, ...(os.orcamentoOrigemId ? [{ orcamentoId: os.orcamentoOrigemId }] : []), { ordemServicoId: os.id }] },
      select: { id: true },
    }),
  ]);
  const comSituacao = os.atividades.filter((a) => a.equipamentos.some((e) => e.situacao));
  if (!comSituacao.length && !pausas.length && !ligadas.length) return;
  // As regras e as pessoas só interessam a partir daqui (a OS sem nada a registrar, o caso comum, já saiu acima)
  const [regras, pessoas] = await Promise.all([regrasDaEmpresa(empresaId), pessoasDaEmpresa(empresaId)]);
  const ctx: Contexto = { config, regras, pessoas };

  const tocadas = new Set<string>(ligadas.map((l) => l.id));
  const novas: string[] = [];
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ocorrencias-os:${os.id}`}))`;
    const ehCorretiva = (o: { osCorretivaId: string | null; orcamentoId: string | null }) =>
      o.osCorretivaId === os.id || (!!os.orcamentoOrigemId && o.orcamentoId === os.orcamentoOrigemId);

    // 1. impedimento: a visita encerrada como "Não concluída" abre "Impedimento em campo" (uma por pausa)
    for (const p of pausas) {
      const r = await abrirOcorrencia({
        empresaId, tipo: "IMPEDIMENTO", origem: "IMPEDIMENTO", clienteId: os.clienteId, unidadeId: os.unidadeId, ordemServicoId: os.id, atividadeId: p.atividadeId,
        tecnicoId: p.atividade.tecnicoId, usuarioId, chaveOrigem: `impedimento:${p.id}`,
        descricao: `Visita da ${os.numero} não concluída: ${p.motivo}${p.observacao?.trim() ? `. ${p.observacao.trim()}` : ""}`,
      }, { db: tx, ctx, agora, avisar: false });
      if (r.criada) novas.push(r.id);
      tocadas.add(r.id);
    }

    // 2. o impedimento resolve quando a mesma atividade é concluída
    const concluidas = os.atividades.map((a) => a.id);
    if (concluidas.length) {
      const imp = await tx.pmocOcorrencia.findMany({ where: { empresaId, ...ABERTA, tipo: "IMPEDIMENTO", atividadeId: { in: concluidas } }, select: { id: true, atividadeId: true, criadoEm: true } });
      for (const o of imp) {
        const a = os.atividades.find((x) => x.id === o.atividadeId)!;
        if (a.concluidaEm && a.concluidaEm < o.criadoEm) continue;
        if (await resolver(tx, { id: o.id, empresaId }, `Visita concluída depois do impedimento (${os.numero}).`, { usuarioId, ordemServicoId: os.id, atividadeId: a.id }, agora)) tocadas.add(o.id);
      }
    }

    // 3. a situação de cada equipamento nas visitas concluídas (cada visita entra uma vez por equipamento)
    if (comSituacao.length) {
      const vistos = new Set((await tx.ocorrenciaEvento.findMany({
        where: { empresaId, atividadeId: { in: comSituacao.map((a) => a.id) }, ocorrencia: { equipamentoId: { not: null } } },
        select: { atividadeId: true, ocorrencia: { select: { equipamentoId: true } } },
      })).map((e) => `${e.atividadeId}:${e.ocorrencia.equipamentoId}`));
      for (const a of comSituacao) {
        const quando = a.concluidaEm ?? agora;
        for (const e of a.equipamentos.filter((x) => x.situacao)) {
          if (vistos.has(`${a.id}:${e.equipamentoId}`)) continue;
          const tipo = tipoDaSituacao(e.situacao);
          const abertas = await tx.pmocOcorrencia.findMany({
            where: { empresaId, ...ABERTA, equipamentoId: e.equipamentoId, tipo: { in: [...TIPOS_DO_EQUIPAMENTO] }, criadoEm: { lte: quando } },
            orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, tipo: true, gravidade: true, osCorretivaId: true, orcamentoId: true },
          });
          const evento = { situacaoEquipamento: e.situacao, ordemServicoId: os.id, atividadeId: a.id, usuarioId };
          if (tipo) {
            const atual = abertas[0];
            if (atual) {
              // A visita volta a achar o problema: entra no histórico (sem duplicar); o tipo segue a situação de agora
              const corretiva = ehCorretiva(atual);
              await tx.pmocOcorrencia.update({
                where: { id: atual.id },
                data: { tipo, confirmarEm: null, confirmarOsId: null, ...(tipo === "PARADO" && atual.gravidade !== "CRITICA" ? { gravidade: "ALTA" } : {}) },
              });
              await registrarEvento(tx, {
                empresaId, ocorrenciaId: atual.id, tipo: corretiva ? "CORRETIVA_CONCLUIDA" : "VISITA", ...evento,
                texto: corretiva ? `Corretiva ${os.numero} concluída e o equipamento continua em ${tipo === "PARADO" ? "Parado" : "Atenção"}.` : textoDaVisita({ situacao: e.situacao!, osNumero: os.numero, necessidade: e.necessidade, observacao: e.observacao }),
              });
              tocadas.add(atual.id);
            } else if (quando >= ctx.config.ligadasEm) {
              const descricao = descricaoDaVisita({ situacao: e.situacao!, necessidade: e.necessidade, observacao: e.observacao, osNumero: os.numero });
              const r = await abrirOcorrencia({
                empresaId, tipo, origem: "SITUACAO", descricao, clienteId: os.clienteId, unidadeId: e.equipamento.unidadeId ?? os.unidadeId,
                equipamentoId: e.equipamentoId, ordemServicoId: os.id, atividadeId: a.id, tecnicoId: a.tecnicoId, usuarioId, situacaoEquipamento: e.situacao,
                textoEvento: `${ROTULO_TIPO[tipo]} na visita da ${os.numero}.`,
              }, { db: tx, ctx, agora, avisar: false });
              if (r.criada) novas.push(r.id);
              tocadas.add(r.id);
            }
            continue;
          }
          // Normal: a corretiva resolve; outra visita pede a confirmação
          for (const o of abertas) {
            if (ehCorretiva(o)) {
              await resolver(tx, { id: o.id, empresaId }, `Corretiva ${os.numero} concluída com o equipamento em Normal.`, evento, agora);
            } else {
              await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { confirmarEm: agora, confirmarOsId: os.id } });
              await registrarEvento(tx, { empresaId, ocorrenciaId: o.id, tipo: "CONFIRMAR", texto: `A visita da ${os.numero} achou o equipamento em Normal. Resolvida? Confirme.`, ...evento });
            }
            tocadas.add(o.id);
          }
        }
      }
    }

    // 4. a corretiva concluída das ocorrências sem a situação do equipamento nela (reclamação, impedimento, ou o técnico não informou)
    if (os.status === "CONCLUIDA") {
      const delas = await tx.pmocOcorrencia.findMany({
        where: { empresaId, ...ABERTA, OR: [{ osCorretivaId: os.id }, ...(os.orcamentoOrigemId ? [{ orcamentoId: os.orcamentoOrigemId }] : [])], confirmarEm: null, eventos: { none: { ordemServicoId: os.id, tipo: { in: ["RESOLVIDA", "CONFIRMAR", "CORRETIVA_CONCLUIDA"] } } } },
        select: { id: true, equipamentoId: true },
      });
      for (const o of delas) {
        if (!o.equipamentoId) {
          await resolver(tx, { id: o.id, empresaId }, `Corretiva ${os.numero} concluída.`, { usuarioId, ordemServicoId: os.id }, agora);
        } else {
          await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { confirmarEm: agora, confirmarOsId: os.id } });
          await registrarEvento(tx, { empresaId, ocorrenciaId: o.id, tipo: "CONFIRMAR", texto: `Corretiva ${os.numero} concluída sem a situação do equipamento. Resolvida? Confirme.`, ordemServicoId: os.id, usuarioId });
        }
        tocadas.add(o.id);
      }
    }
  }, { timeout: 30_000 });

  await avisarSeManda(empresaId, novas, ctx);
  if (tocadas.size) await atualizarEtapas(empresaId, { ids: [...tocadas].filter((id) => !novas.includes(id)), usuarioId, ctx, agora });
}

/* ───────── as ações do escritório ───────── */

export interface Ator { empresaId: string; usuarioId: string; tipos: TipoOcorrencia[] }

/** As ocorrências destes ids que o ator trata (as outras ficam de fora); nenhuma = 404 */
async function dasQueTrata(ator: Ator, ids: string[], extra: Prisma.PmocOcorrenciaWhereInput = {}) {
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId: ator.empresaId, ...DO_A34, id: { in: ids.slice(0, 200) }, tipo: { in: ator.tipos }, ...extra },
    select: { id: true, tipo: true, etapa: true, situacao: true, dispensadaEm: true, confirmarEm: true, confirmarOs: { select: { numero: true } } },
  });
  if (!linhas.length) throw new ErroOcorrencias("Nenhuma das pendências escolhidas está liberada para esta conta.", 404);
  return linhas;
}

/** Dispensa (com o motivo) as abertas escolhidas */
export async function dispensar(ator: Ator, ids: string[], motivo: string, agora = new Date()): Promise<number> {
  const linhas = await dasQueTrata(ator, ids, ABERTA);
  let n = 0;
  for (const o of linhas) {
    const { count } = await prisma.pmocOcorrencia.updateMany({
      where: { id: o.id, dispensadaEm: null, situacao: { not: "RESOLVIDA" } },
      data: { dispensadaEm: agora, dispensaMotivo: motivo, dispensadaPorId: ator.usuarioId, confirmarEm: null, confirmarOsId: null, etapa: "DISPENSADA", etapaEm: agora },
    });
    if (!count) continue;
    n++;
    await registrarEvento(prisma, { empresaId: ator.empresaId, ocorrenciaId: o.id, tipo: "DISPENSADA", texto: `Dispensada: ${motivo}`, usuarioId: ator.usuarioId });
  }
  return n;
}

/** "Resolvida? Confirmar": sim resolve; não volta para a etapa em que estava */
export async function confirmarResolucao(ator: Ator, id: string, resolvida: boolean, agora = new Date()): Promise<void> {
  const [o] = await dasQueTrata(ator, [id], { ...ABERTA, confirmarEm: { not: null } });
  if (resolvida) {
    await resolver(prisma, { id: o.id, empresaId: ator.empresaId }, `Confirmada como resolvida${o.confirmarOs ? ` depois da visita da ${o.confirmarOs.numero}` : ""}.`, { usuarioId: ator.usuarioId }, agora);
    return;
  }
  await prisma.pmocOcorrencia.update({ where: { id: o.id }, data: { confirmarEm: null, confirmarOsId: null } });
  await registrarEvento(prisma, { empresaId: ator.empresaId, ocorrenciaId: o.id, tipo: "NAO_RESOLVIDA", texto: "O escritório confirmou que ainda não está resolvida.", usuarioId: ator.usuarioId });
  await atualizarEtapas(ator.empresaId, { ids: [o.id], usuarioId: ator.usuarioId, agora });
}

/** Resolve à mão (o que foi feito) */
export async function resolverAMao(ator: Ator, id: string, texto: string, agora = new Date()): Promise<void> {
  const [o] = await dasQueTrata(ator, [id], ABERTA);
  await resolver(prisma, { id: o.id, empresaId: ator.empresaId }, texto, { usuarioId: ator.usuarioId }, agora);
}

/**
 * OP M5 (18/12, Edione): corrige a descrição e o equipamento de uma pendência aberta. O equipamento tem de ser do
 * cliente da pendência (sem cliente, de qualquer local da empresa, e o cliente passa a ser o dele); o local segue o do
 * equipamento. Sem equipamento, o local fica como estava. O que mudou vai para o histórico.
 */
export async function editarOcorrencia(ator: Ator, id: string, e: { descricao: string; equipamentoId: string | null }): Promise<void> {
  const [o] = await dasQueTrata(ator, [id], ABERTA);
  const atual = await prisma.pmocOcorrencia.findUniqueOrThrow({
    where: { id: o.id },
    select: { descricao: true, clienteId: true, unidadeId: true, equipamentoId: true, equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } } },
  });
  const data: Prisma.PmocOcorrenciaUncheckedUpdateInput = {};
  const mudou: string[] = [];
  if (e.descricao !== atual.descricao) { data.descricao = e.descricao; mudou.push(`descrição (era: ${atual.descricao.slice(0, 300)})`); }
  if (e.equipamentoId !== atual.equipamentoId) {
    if (e.equipamentoId) {
      const eq = await prisma.equipamento.findFirst({
        where: { id: e.equipamentoId, empresaId: ator.empresaId, ...(atual.clienteId ? { unidade: { clienteId: atual.clienteId } } : {}) },
        select: { unidadeId: true, nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { clienteId: true } } },
      });
      if (!eq) throw new ErroOcorrencias(atual.clienteId ? "Equipamento não encontrado neste cliente. Atualize a página." : "Equipamento não encontrado. Atualize a página.", 400);
      data.equipamentoId = e.equipamentoId;
      data.unidadeId = eq.unidadeId;
      if (!atual.clienteId && eq.unidade?.clienteId) data.clienteId = eq.unidade.clienteId;
      mudou.push(`equipamento (${atual.equipamento ? rotuloDoEquipamento(atual.equipamento) : "sem equipamento"} → ${rotuloDoEquipamento(eq)})`);
    } else {
      data.equipamentoId = null;
      mudou.push(`equipamento (${atual.equipamento ? rotuloDoEquipamento(atual.equipamento) : "sem equipamento"} → sem equipamento)`);
    }
  }
  if (!mudou.length) return;
  await prisma.pmocOcorrencia.update({ where: { id: o.id }, data });
  await registrarEvento(prisma, { empresaId: ator.empresaId, ocorrenciaId: o.id, tipo: "EDITADA", texto: `Editada: ${mudou.join("; ")}.`, usuarioId: ator.usuarioId });
}

/** Reabre a resolvida ou a dispensada */
export async function reabrir(ator: Ator, id: string, agora = new Date()): Promise<void> {
  const [o] = await dasQueTrata(ator, [id], { OR: [{ situacao: "RESOLVIDA" }, { dispensadaEm: { not: null } }] });
  await prisma.pmocOcorrencia.update({
    where: { id: o.id },
    data: { situacao: "ABERTA", resolvidaEm: null, resolucao: null, resolvidaPorId: null, dispensadaEm: null, dispensaMotivo: null, dispensadaPorId: null, confirmarEm: null, confirmarOsId: null, etapa: null },
  });
  await registrarEvento(prisma, { empresaId: ator.empresaId, ocorrenciaId: o.id, tipo: "REABERTA", texto: "Reaberta pelo escritório.", usuarioId: ator.usuarioId });
  await atualizarEtapas(ator.empresaId, { ids: [o.id], usuarioId: ator.usuarioId, agora });
}

/* ───────── a lista do painel ───────── */

export interface FiltroPainel { tipos: TipoOcorrencia[]; situacao: "abertas" | "encerradas"; etapa?: EtapaOcorrencia | null; busca?: string | null; minhas?: string | null }

export async function listarOcorrencias(empresaId: string, f: FiltroPainel, agora = new Date()) {
  const busca = f.busca?.trim();
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: await ignorarAcento<Prisma.PmocOcorrenciaWhereInput>("PmocOcorrencia", empresaId, {
      empresaId, ...DO_A34, tipo: { in: f.tipos },
      ...(f.situacao === "abertas" ? { situacao: { not: "RESOLVIDA" }, dispensadaEm: null } : { OR: [{ situacao: "RESOLVIDA" }, { dispensadaEm: { not: null } }] }),
      ...(f.etapa ? { etapa: f.etapa } : {}),
      ...(f.minhas ? { responsaveis: { has: f.minhas } } : {}),
      ...(busca ? { OR: [
        { descricao: { contains: busca, mode: "insensitive" as const } },
        { cliente: { OR: [{ nome: { contains: busca, mode: "insensitive" as const } }, { nomeFantasia: { contains: busca, mode: "insensitive" as const } }] } },
        { equipamento: { OR: [{ nome: { contains: busca, mode: "insensitive" as const } }, { patrimonio: { contains: busca, mode: "insensitive" as const } }] } },
      ] } : {}),
    }),
    orderBy: [{ criadoEm: "asc" }],
    select: {
      id: true, tipo: true, origem: true, gravidade: true, descricao: true, criadoEm: true, etapa: true, etapaEm: true, resolvidaEm: true, dispensaMotivo: true,
      responsaveis: true, reincidenteDeId: true, clienteId: true, unidadeId: true, equipamentoId: true, atividadeId: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
      equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true, localizacao: true } },
      ordemServico: { select: { id: true, numero: true } },
      _count: { select: { eventos: true } },
      ...SELECT_LIGACOES,
    },
  });
  const nomes = new Map((await prisma.usuario.findMany({ where: { id: { in: [...new Set(linhas.flatMap((l) => l.responsaveis))] } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
  return linhas.map((l) => {
    const etapa = (l.etapa as EtapaOcorrencia | null) ?? etapaDaLinha(l);
    const corretiva = corretivaDa(l);
    return {
      id: l.id, tipo: l.tipo as TipoOcorrencia, origem: l.origem, gravidade: l.gravidade, descricao: l.descricao,
      etapa, aberta: etapaAberta(etapa), criadoEm: l.criadoEm.toISOString(),
      diasAberta: diasEntre(l.criadoEm, agora), diasNaEtapa: diasEntre(l.etapaEm ?? l.criadoEm, agora),
      reincidente: !!l.reincidenteDeId, eventos: l._count.eventos, dispensaMotivo: l.dispensaMotivo,
      clienteId: l.clienteId, unidadeId: l.unidadeId,
      cliente: l.cliente ? l.cliente.nomeFantasia || l.cliente.nome : null, unidade: l.unidade?.nome ?? null,
      equipamento: l.equipamento ? { id: l.equipamentoId!, nome: rotuloDoEquipamento(l.equipamento), local: l.equipamento.localizacao?.trim() || null } : null,
      os: l.ordemServico, orcamento: l.orcamento ? { id: l.orcamento.id, codigo: l.orcamento.codigo, status: l.orcamento.status } : null,
      corretiva: corretiva ? { id: corretiva.id, numero: corretiva.numero, status: corretiva.status } : null,
      responsaveis: l.responsaveis.map((id) => nomes.get(id)).filter((x): x is string => !!x),
      confirmar: etapa === "CONFIRMAR",
    };
  });
}
export type LinhaPainel = Awaited<ReturnType<typeof listarOcorrencias>>[number];

/**
 * As fotos do problema: as do equipamento em cada visita registrada na ocorrência (o antes e as do checklist; o
 * "depois" não é o problema). O mesmo critério na gaveta do painel e no portal. null: sem equipamento ou sem visita.
 */
export function ondeFotosDoProblema(empresaId: string, o: { equipamentoId: string | null; atividadeId: string | null; eventos: { atividadeId: string | null }[] }): Prisma.FotoAtendimentoWhereInput | null {
  const atividades = [...new Set([o.atividadeId, ...o.eventos.map((e) => e.atividadeId)].filter((x): x is string => !!x))];
  if (!o.equipamentoId || !atividades.length) return null;
  return { empresaId, equipamentoId: o.equipamentoId, atividadeId: { in: atividades }, OR: [{ momento: null }, { momento: { not: "DEPOIS" } }] };
}

/** O histórico e as fotos de uma ocorrência (a gaveta do painel) */
export async function detalheOcorrencia(empresaId: string, id: string, tipos: TipoOcorrencia[]) {
  const o = await prisma.pmocOcorrencia.findFirst({
    where: { id, empresaId, ...DO_A34, tipo: { in: tipos } },
    select: {
      id: true, atividadeId: true, equipamentoId: true, reincidenteDe: { select: { id: true, criadoEm: true, resolvidaEm: true } },
      eventos: { orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, tipo: true, texto: true, criadoEm: true, usuarioId: true, atividadeId: true, ordemServicoId: true } },
    },
  });
  if (!o) return null;
  const onde = ondeFotosDoProblema(empresaId, o);
  const fotos = onde ? await prisma.fotoAtendimento.findMany({ where: onde, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, legenda: true, criadoEm: true } }) : [];
  const usuarios = new Map((await prisma.usuario.findMany({ where: { id: { in: o.eventos.map((e) => e.usuarioId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
  return {
    reincidenteDe: o.reincidenteDe ? { id: o.reincidenteDe.id, resolvidaEm: o.reincidenteDe.resolvidaEm?.toISOString() ?? null } : null,
    eventos: o.eventos.map((e) => ({ id: e.id, tipo: e.tipo, texto: e.texto, criadoEm: e.criadoEm.toISOString(), quem: e.usuarioId ? usuarios.get(e.usuarioId) ?? null : null, osId: e.ordemServicoId })),
    fotos: fotos.map((f) => ({ id: f.id, legenda: f.legenda, criadoEm: f.criadoEm.toISOString() })),
  };
}

/** O sino: as abertas que estão com a pessoa (responsável agora), dos tipos cuja regra avisa no sino */
export interface ContagemOcorrenciasSino { ocorrenciasComigo: number; ocorrenciaComigoId: string | null; /** A aba da mais nova: a lista do sino abre nela */ ocorrenciaComigoAba: string | null }
export const SEM_OCORRENCIAS_SINO: ContagemOcorrenciasSino = { ocorrenciasComigo: 0, ocorrenciaComigoId: null, ocorrenciaComigoAba: null };

export async function contarOcorrenciasDoSino(empresaId: string, usuarioId: string): Promise<ContagemOcorrenciasSino> {
  const config = await configOcorrencias(empresaId);
  if (!config.ligadas) return SEM_OCORRENCIAS_SINO;
  const regras = await regrasDaEmpresa(empresaId);
  const tipos = (Object.keys(regras) as TipoOcorrencia[]).filter((t) => regras[t].avisoSino);
  if (!tipos.length) return SEM_OCORRENCIAS_SINO;
  const where: Prisma.PmocOcorrenciaWhereInput = { empresaId, ...ABERTA, tipo: { in: tipos }, responsaveis: { has: usuarioId } };
  const [n, ultima] = await Promise.all([
    prisma.pmocOcorrencia.count({ where }),
    prisma.pmocOcorrencia.findFirst({ where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, tipo: true } }),
  ]);
  return { ocorrenciasComigo: n, ocorrenciaComigoId: ultima?.id ?? null, ocorrenciaComigoAba: ultima?.tipo ? abaDoTipo(ultima.tipo as TipoOcorrencia)?.id ?? null : null };
}

/** O número do menu: as abertas dos tipos que a pessoa trata */
export async function contarAbertas(empresaId: string, tipos: TipoOcorrencia[]): Promise<number> {
  if (!tipos.length) return 0;
  return prisma.pmocOcorrencia.count({ where: { empresaId, ...ABERTA, tipo: { in: tipos } } });
}
