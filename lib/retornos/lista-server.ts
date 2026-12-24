/**
 * RETORNO PROGRAMADO, PR 4: a lista "Retornos previstos" (rascunho aprovado, tela 3).
 *
 * Previsão dos próximos serviços de clientes sem contrato, por mês, com a quantidade e o valor estimado. É só previsão:
 * não entra em faturamento nem nos números de OS. Os números do topo não dependem do filtro nem da busca.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { configDoRetorno } from "@/lib/retornos/config-servidor";
import {
  SITUACOES_DO_FILTRO, SITUACOES_EM_ABERTO, agruparPorMes, ordemDoFiltro, retornoEmAberto, seloDoRetorno, somarDias, urlConfirmarRetorno,
  type FiltroRetornos, type SituacaoRetorno,
} from "@/lib/retornos/regras";

/** Teto de linhas da lista (o filtro e a busca afinam) */
export const LIMITE_LISTA_RETORNOS = 500;
const diaCivil = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export interface LinhaRetornoPrevisto {
  id: string; dataPrevista: string; situacao: SituacaoRetorno;
  selo: { texto: string; tom: "previsto" | "acento" | "ok" | "atencao" };
  cliente: { id: string; nome: string }; local: string | null; servico: string | null; equipamentos: number;
  ultimaVisita: string | null; valorEstimado: number | null;
  /** Para onde a linha leva: a tela de confirmar (quando já está em Pendências) ou a ficha do cliente */
  href: string;
}

export interface ResumoRetornos {
  proximos30: { quantidade: number; valor: number };
  proximos90: { quantidade: number; valor: number };
  confirmadosNoAno: number; desistenciasNoAno: number;
}

/**
 * A data da última OS concluída de cada cliente, numa consulta só: por local quando o retorno tem local,
 * senão a mais recente do cliente em qualquer local. Chave "clienteId|unidadeId".
 */
export async function datasDaUltimaVisita(empresaId: string, clienteIds: string[]) {
  const mapa = new Map<string, string>();
  if (clienteIds.length === 0) return mapa;
  const grupos = await prisma.ordemServico.groupBy({
    by: ["clienteId", "unidadeId"],
    where: { empresaId, clienteId: { in: [...new Set(clienteIds)] }, status: "CONCLUIDA", dataConclusao: { not: null } },
    _max: { dataConclusao: true },
  });
  for (const g of grupos) {
    const d = g._max.dataConclusao ? hojeISO(g._max.dataConclusao) : null;
    if (!d || !g.clienteId) continue;
    if (g.unidadeId) mapa.set(`${g.clienteId}|${g.unidadeId}`, d);
    const doCliente = mapa.get(`${g.clienteId}|`);
    if (!doCliente || d > doCliente) mapa.set(`${g.clienteId}|`, d);
  }
  return mapa;
}

/** Cliente com contrato ativo não entra na previsão: a manutenção segue o contrato (a mesma regra da pendência) */
const SEM_CONTRATO = { cliente: { contratos: { none: { status: "ATIVO" as const } } } };

async function somaAte(empresaId: string, ate: string) {
  const where = { empresaId, situacao: { in: [...SITUACOES_EM_ABERTO] }, ...SEM_CONTRATO, dataPrevista: { lte: diaCivil(ate) } };
  const [quantidade, soma] = await Promise.all([
    prisma.retornoProgramado.count({ where }),
    prisma.retornoProgramado.aggregate({ where, _sum: { valorEstimado: true } }),
  ]);
  return { quantidade, valor: num(soma._sum.valorEstimado) ?? 0 };
}

/** Os números do topo: em aberto até 30 e 90 dias (o atrasado conta), confirmados e desistências no ano */
export async function resumoRetornos(empresaId: string, agora = new Date()): Promise<ResumoRetornos> {
  const hoje = hojeISO(agora);
  const inicioDoAno = new Date(`${hoje.slice(0, 4)}-01-01T03:00:00.000Z`); // 00:00 de Brasília
  const noAno = (situacao: SituacaoRetorno) => prisma.retornoProgramado.count({ where: { empresaId, situacao, fechadoEm: { gte: inicioDoAno } } });
  const [proximos30, proximos90, confirmadosNoAno, desistenciasNoAno] = await Promise.all([
    somaAte(empresaId, somarDias(hoje, 30)), somaAte(empresaId, somarDias(hoje, 90)), noAno("CONFIRMADO"), noAno("DESISTIU"),
  ]);
  return { proximos30, proximos90, confirmadosNoAno, desistenciasNoAno };
}

/** A lista por mês, com o filtro de situação e a busca por cliente ou local */
export async function retornosPrevistos(empresaId: string, filtro: FiltroRetornos, busca = "", agora = new Date()) {
  const hoje = hojeISO(agora);
  const { avisoDias } = await configDoRetorno(empresaId);
  const situacoes = SITUACOES_DO_FILTRO[filtro];
  const termo = busca.trim().slice(0, 100);
  const contem = { contains: termo, mode: "insensitive" as const };
  const ordem = ordemDoFiltro(filtro);
  const linhas = await prisma.retornoProgramado.findMany({
    where: await ignorarAcento<Prisma.RetornoProgramadoWhereInput>("RetornoProgramado", empresaId, {
      empresaId,
      ...(situacoes ? { situacao: { in: [...situacoes] } } : {}),
      ...(situacoes?.every(retornoEmAberto) ? SEM_CONTRATO : {}),
      ...(termo ? { OR: [{ cliente: { nome: contem } }, { cliente: { nomeFantasia: contem } }, { unidade: { nome: contem } }] } : {}),
    }),
    orderBy: [{ dataPrevista: ordem }, { criadoEm: ordem }],
    take: LIMITE_LISTA_RETORNOS + 1,
    select: {
      id: true, situacao: true, dataPrevista: true, dataOriginal: true, valorEstimado: true, clienteId: true, unidadeId: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, contratos: { where: { status: "ATIVO" }, take: 1, select: { id: true } } } },
      unidade: { select: { nome: true } }, tipoOs: { select: { nome: true } },
      _count: { select: { equipamentos: true } },
    },
  });
  const cortada = linhas.length > LIMITE_LISTA_RETORNOS;
  const usadas = cortada ? linhas.slice(0, LIMITE_LISTA_RETORNOS) : linhas;
  const visitas = await datasDaUltimaVisita(empresaId, usadas.map((l) => l.clienteId));
  const tela: LinhaRetornoPrevisto[] = usadas.map((l) => {
    const dataPrevista = dataISO(l.dataPrevista)!;
    const situacao = l.situacao as SituacaoRetorno;
    const selo = retornoEmAberto(situacao) && l.cliente.contratos.length
      ? { texto: "Segue o contrato", tom: "previsto" as const, aConfirmar: false }
      : seloDoRetorno({ situacao, dataPrevista, dataOriginal: dataISO(l.dataOriginal) }, hoje, avisoDias);
    return {
      id: l.id, dataPrevista, situacao, selo: { texto: selo.texto, tom: selo.tom },
      cliente: { id: l.cliente.id, nome: l.cliente.nomeFantasia || l.cliente.nome },
      local: l.unidade?.nome ?? null, servico: l.tipoOs?.nome ?? null, equipamentos: l._count.equipamentos,
      ultimaVisita: visitas.get(`${l.clienteId}|${l.unidadeId ?? ""}`) ?? null,
      valorEstimado: num(l.valorEstimado),
      href: selo.aConfirmar ? urlConfirmarRetorno(l.id) : `/clientes/${l.cliente.id}`,
    };
  });
  return { meses: agruparPorMes(tela), total: tela.length, cortada };
}
