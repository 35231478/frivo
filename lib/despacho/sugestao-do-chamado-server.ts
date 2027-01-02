/** CHAMADO QUE SE RESOLVE, o lado do servidor: junta a agenda, a jornada, a habilidade, a distância e o prazo. Só leitura. */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, instanteBR } from "@/lib/fuso";
import { formatarDataHora } from "@/lib/utils";
import { PRIORIDADES_EMERGENCIAIS, expedienteDoDia, horaDeMinutos, type Jornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa, limitesPrometidos } from "@/lib/atendimento/prazo-server";
import { DURACAO_PADRAO_MIN } from "@/lib/calendario/sugestao-horario";
import { proximoDiaUtil, type LocalDaVisita, type Ocupacao, type VisitaNaFila } from "@/lib/calendario/fila-de-visitas";
import { lugaresDasVisitas } from "@/lib/calendario/fila-de-visitas-server";
import { faixasDoColaborador } from "@/lib/colaborador/jornada";
import { SELECT_AUSENCIA } from "@/lib/operacao/ausencia";
import { equipesDoContrato } from "@/lib/contratos/equipe-preventiva-server";
import { motivoDeNaoIr, quemPode, type Candidato } from "./quem-pode";
import { candidatosDoDia, localDe, minutosBR } from "./quem-pode-server";
import { foraDoExpediente, trechosDePlantao, type TrechoDePlantao } from "./plantao";
import { MAX_OPCOES, chamaPlantao, cumprePrazo, motivoDoConcorrente, ordenarConcorrentes, type ConcorrenteDoChamado, type SugestaoDoChamado } from "./sugestao-do-chamado";

const UM_ANO_MS = 365 * 86_400_000;

export interface PedidoDeSugestao {
  empresaId: string;
  os: { clienteId: string; unidadeId: string | null; prioridade: string; urgenciaCliente?: string | null; origem: string | null; chamadoAbertoEm: Date | null };
  tipoOs: { id: string; nome: string } | null;
  contratoId: string | null;
  /** Quem pede pode ver o Mapa (Equipes › Gerenciar): a distância parte da última posição */
  verPosicao: boolean;
  /** Só esta pessoa, ou só esta equipe (a Frivo IA, quando quem pede já disse quem vai): a habilidade não a tira, como na escolha da tela */
  so?: { executor: ConcorrenteDoChamado["executor"]; tecnicoIds: string[] };
  agora?: Date;
}

interface Executor { chave: string; executor: ConcorrenteDoChamado["executor"]; tecnicoIds: string[]; doContrato: ConcorrenteDoChamado["doContrato"]; plantao?: TrechoDePlantao }

/** Quem já concluiu visita neste cliente nos últimos 12 meses */
async function quemJaAtende(empresaId: string, clienteId: string, agora: Date): Promise<Set<string>> {
  const visita = { empresaId, status: "CONCLUIDA", concluidaEm: { gte: new Date(+agora - UM_ANO_MS) }, ordemServico: { clienteId } } as const;
  const quem = await prisma.tecnico.findMany({ where: { empresaId, OR: [{ atividadesOs: { some: visita } }, { atividadesEquipe: { some: { atividade: visita } } }] }, select: { id: true } });
  return new Set(quem.map((t) => t.id));
}

/** Cada colaborador apto; nos tipos que usam a equipe do contrato, também ela e a reserva. A corretiva não a usa */
async function executoresPossiveis(p: PedidoDeSugestao, aptos: readonly Candidato[]): Promise<Executor[]> {
  if (p.so) return p.so.tecnicoIds.length ? [{ chave: `${p.so.executor.tipo}:${p.so.executor.id}`, ...p.so, doContrato: null }] : [];
  const lista: Executor[] = aptos.map((c) => ({ chave: `tecnico:${c.id}`, executor: { tipo: "tecnico", id: c.id, nome: c.nome }, tecnicoIds: [c.id], doContrato: null }));
  if (!p.contratoId || !p.tipoOs) return lista;
  const doContrato = await equipesDoContrato(p.empresaId, p.contratoId);
  if (!doContrato.tipos.includes(p.tipoOs.id)) return lista;
  for (const [papel, e] of [["titular", doContrato.equipe], ["reserva", doContrato.reserva]] as const) {
    if (!e?.ativa) continue;
    if (e.tipo === "tecnico") { const t = lista.find((x) => x.chave === `tecnico:${e.id}`); if (t) t.doContrato ??= papel; continue; }
    const eq = await prisma.equipe.findFirst({ where: { id: e.id, empresaId: p.empresaId }, select: { liderId: true, membros: { select: { id: true } } } });
    const membros = [...new Set([eq?.liderId, ...(eq?.membros ?? []).map((m) => m.id)])].filter((id): id is string => aptos.some((c) => c.id === id));
    if (membros.length) lista.push({ chave: `equipe:${e.id}`, executor: { tipo: "equipe", id: e.id, nome: e.nome }, tecnicoIds: membros, doContrato: papel });
  }
  return lista;
}

/** D-75: as horas de plantão de cada colaborador até a empresa abrir; vazio com ela aberta. De férias ou afastado, ninguém */
async function dePlantao(empresaId: string, executores: readonly Executor[], jornada: Jornada, hoje: string, agoraMin: number): Promise<Executor[]> {
  if (!foraDoExpediente(jornada, hoje, agoraMin)) return [];
  const soTecnico = executores.filter((e) => e.executor.tipo === "tecnico");
  const fichas = new Map((await prisma.tecnico.findMany({
    where: { empresaId, id: { in: soTecnico.map((e) => e.executor.id) }, statusColaborador: { notIn: ["FERIAS", "AFASTADO"] } }, select: { id: true, ...SELECT_AUSENCIA },
  })).map((f) => [f.id, f]));
  return soTecnico.flatMap((e) => {
    const f = fichas.get(e.executor.id);
    return !f || f.jornadaEscala ? [] : trechosDePlantao(faixasDoColaborador(f), jornada, hoje, agoraMin).map((plantao, i) => ({ ...e, chave: `plantao:${e.executor.id}:${i}`, plantao }));
  });
}

/** Hoje: até agora ninguém está livre, e a visita em andamento prende até acabar. Parte de onde a pessoa está */
function ocupadoAteAgora(c: Candidato, dia: string, agoraMin: number): Ocupacao[] {
  const local = (id: string, l: Candidato["posicao"]): LocalDaVisita | null => (l ? { id, ...l } : null);
  return [
    { tecnicoId: c.id, dia, inicioMin: 0, duracaoMin: Math.max(agoraMin, 1), local: local("posicao", c.posicao) },
    ...c.visitas.flatMap((v) => (v.inicioMin !== null && v.fimMin !== null && v.fimMin > agoraMin ? [{ tecnicoId: c.id, dia, inicioMin: v.inicioMin, duracaoMin: v.fimMin - v.inicioMin, local: local(v.id, v.local) }] : [])),
  ];
}

export async function sugestaoDoChamado(p: PedidoDeSugestao): Promise<SugestaoDoChamado> {
  const agora = p.agora ?? new Date(), hoje = chaveDiaBR(agora), agoraMin = minutosBR(agora);
  const lerDia = (dia: string) => candidatosDoDia(p.empresaId, dia, { agora, verPosicao: p.verPosicao, semNumero: true });
  const [jornada, deHoje, atendem, unidade] = await Promise.all([
    jornadaDaEmpresa(prisma, p.empresaId), lerDia(hoje), quemJaAtende(p.empresaId, p.os.clienteId, agora),
    p.os.unidadeId ? prisma.unidade.findFirst({ where: { id: p.os.unidadeId, empresaId: p.empresaId }, select: { latitude: true, longitude: true } }) : null,
  ]);
  // A folga do dia é da fila, que procura o próximo dia; aqui só sai quem não tem a habilidade
  const habilidade = p.so ? null : p.tipoOs?.id ?? null;
  const aptos = deHoje.filter((c) => !motivoDeNaoIr({ ...c, ausente: null }, habilidade));
  const [prazo, deSempre] = await Promise.all([limitesPrometidos(prisma, { ...p.os, empresaId: p.empresaId, contratoId: p.contratoId }), executoresPossiveis(p, aptos)]);
  const textoDoPrazo = prazo.comparecerAte ?? prazo.resolverAte;
  const vazia: SugestaoDoChamado = { opcoes: [], prazo: textoDoPrazo && formatarDataHora(textoDoPrazo) };
  if (!deSempre.length) return vazia;
  const executores = chamaPlantao(p.os) ? [...(await dePlantao(p.empresaId, deSempre, jornada, hoje, agoraMin)), ...deSempre] : deSempre;

  const primeiroDia = expedienteDoDia(jornada, hoje) ? hoje : proximoDiaUtil(hoje, jornada);
  const naFila: VisitaNaFila[] = executores.map((e) => ({
    chave: e.chave, dia: primeiroDia, tecnicos: e.tecnicoIds, local: p.os.unidadeId ? { id: p.os.unidadeId } : null,
    ...(e.plantao && { dia: e.plantao.dia, limites: { de: e.plantao.dia, ate: e.plantao.dia }, janela: { inicio: e.plantao.inicio, fim: e.plantao.fim } }),
  }));
  // Cada opção é medida sozinha: a hora de uma não ocupa a agenda da outra
  const lugares = await lugaresDasVisitas(prisma, p.empresaId, naFila, "00:00", { cadaUmaSozinha: true, jaOcupado: aptos.flatMap((c) => ocupadoAteAgora(c, hoje, agoraMin)) });

  const dias = [...new Set([...lugares.values()].map((l) => l.dia))].filter((d) => d !== hoje);
  const porDia = new Map([[hoje, deHoje], ...(await Promise.all(dias.map(async (d) => [d, await lerDia(d)] as const)))]);
  const concorrentes = executores.flatMap((e): ConcorrenteDoChamado[] => {
    const l = lugares.get(e.chave);
    // A fila que não achou lugar devolve o começo do dia: não é uma sugestão
    if (!l || l.inicioMin === 0 || (l.dia === hoje && l.inicioMin < agoraMin)) return [];
    const quem = quemPode({ id: "", inicioMin: l.inicioMin, duracaoMin: null, tipoOsId: habilidade, local: localDe(unidade) }, (porDia.get(l.dia) ?? []).filter((c) => e.tecnicoIds.includes(c.id))
      .map((c) => (e.plantao ? { ...c, ausente: null } : c))); // a madrugada do plantão é do dia seguinte, em que a pessoa pode não trabalhar
    if (quem.length !== e.tecnicoIds.length || quem.some((q) => !q.livre)) return [];
    const responsavel = quem.find((q) => q.id === e.tecnicoIds[0])!;
    const [a, m, d] = l.dia.split("-").map(Number);
    const inicio = instanteBR(a, m - 1, d, Math.floor(l.inicioMin / 60), l.inicioMin % 60);
    return [{
      executor: e.executor, tecnicoIds: e.tecnicoIds, doContrato: e.doContrato, dia: l.dia, inicioMin: l.inicioMin, inicio, fim: new Date(+inicio + DURACAO_PADRAO_MIN * 60_000),
      km: responsavel.km, noDia: responsavel.noDia, jaAtende: e.tecnicoIds.some((id) => atendem.has(id)), plantao: !!e.plantao,
    }];
  });
  // Cada pessoa aparece uma vez, na melhor hora dela
  const melhores = ordenarConcorrentes(concorrentes, { urgente: (PRIORIDADES_EMERGENCIAIS as readonly string[]).includes(p.os.prioridade), prazo })
    .filter((c, i, l) => l.findIndex((x) => x.executor.tipo === c.executor.tipo && x.executor.id === c.executor.id) === i).slice(0, MAX_OPCOES);
  const fichas = await prisma.tecnico.findMany({
    where: { empresaId: p.empresaId, id: { in: melhores.map((c) => c.tecnicoIds[0]) } },
    select: { id: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true },
  });
  const comJornada = new Set(fichas.filter((f) => !f.jornadaEscala && faixasDoColaborador(f).length).map((f) => f.id));
  return {
    ...vazia,
    opcoes: melhores.map((c) => ({
      executor: c.executor, tecnicoIds: c.tecnicoIds, dia: c.dia, hora: horaDeMinutos(c.inicioMin), noPrazo: cumprePrazo(c, prazo),
      motivo: motivoDoConcorrente(c, { tipoOs: p.tipoOs?.nome ?? null, jornadaPropria: comJornada.has(c.tecnicoIds[0]), prazo }),
    })),
  };
}
