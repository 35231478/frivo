import type { Prisma } from "@prisma/client";
import { chaveDiaBR, hojeDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";
import { lerPaginacao, um, type ParamsUrl, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { VEICULO_AVISO_DIAS_PADRAO } from "@/lib/veiculos/despesas";
import { whereChecklistNoPeriodo } from "@/lib/veiculos/frequencia-checklist";

/**
 * Filtros/ordenação/indicadores da listagem de veículos, lidos da URL (server-side) —
 * mesmo modelo da listagem de equipamentos: a URL é a fonte da verdade e a busca,
 * os filtros e a paginação rodam no banco.
 */

export const TIPOS_VEICULO: Record<string, string> = { CARRO: "Carro", VAN: "Van", MOTO: "Moto", CAMINHAO: "Caminhão", OUTRO: "Outro" };
export { LABELS_STATUS_VEICULO } from "@/lib/veiculos/status";

export type OrdemVeiculos = "placa" | "modelo" | "ano" | "revisao" | "marca" | "tipo" | "status" | "responsavel" | "renavam" | "criadoEm";
const ORDENS: OrdemVeiculos[] = ["placa", "modelo", "ano", "revisao", "marca", "tipo", "status", "responsavel", "renavam", "criadoEm"];

/**
 * Avisos da frota (um por vez, como o filtro de garantia dos equipamentos). `documentos` = vencido OU vencendo
 * nos próximos 30 dias: o que o sino conta em "Documentos de veículo vencendo" (o link do sino abre com ele).
 */
/** `revisao` = vencida OU próxima, o que o sino conta em "Revisão de veículo" */
export type AvisoVeiculo = "" | "doc_vencido" | "doc_vencendo" | "documentos" | "revisao_vencida" | "revisao_proxima" | "revisao" | "avaria" | "sem_checklist";
const AVISOS: AvisoVeiculo[] = ["doc_vencido", "doc_vencendo", "documentos", "revisao_vencida", "revisao_proxima", "revisao", "avaria", "sem_checklist"];

export interface FiltrosVeiculos {
  q: string;
  tipos: string[];
  /** "ativo" = a frota (Disponível + Em manutenção); inativos ficam escondidos por padrão. */
  status: "ativo" | "disponivel" | "manutencao" | "inativo" | "todos";
  aviso: AvisoVeiculo;
  ordem: OrdemVeiculos;
  dir: "asc" | "desc";
  pagina: number;
  porPagina: number;
}

export function lerFiltrosVeiculos(sp: ParamsUrl): FiltrosVeiculos {
  const status = um(sp.status);
  const aviso = um(sp.aviso) as AvisoVeiculo;
  const ordem = um(sp.ordem) as OrdemVeiculos;
  return {
    q: um(sp.q).trim().slice(0, 80),
    tipos: um(sp.tipos).split(",").filter((t) => t in TIPOS_VEICULO),
    // Link antigo "?inativos=1" (lista anterior) continua mostrando todos
    status: status === "disponivel" || status === "manutencao" || status === "inativo" || status === "todos" ? status : um(sp.inativos) === "1" ? "todos" : "ativo",
    aviso: AVISOS.includes(aviso) ? aviso : "",
    ordem: ORDENS.includes(ordem) ? ordem : "placa",
    dir: um(sp.dir) === "desc" ? "desc" : "asc",
    ...lerPaginacao(sp, TAMANHO_OPERACIONAL),
  };
}

/**
 * Referências de data usadas nos avisos (mesma regra do sino de alertas: 30 dias), no calendário de
 * Brasília. `inicioHoje`/`limite` comparam DIAS civis (vencimento, revisão); `inicioHojeInstante`
 * compara instantes (checklist preenchido hoje).
 */
export function datasAviso(agora = new Date(), dias = VEICULO_AVISO_DIAS_PADRAO) {
  const inicioHoje = hojeDiaCivil(agora);
  // Os dias de aviso da empresa (Configurações › veiculoAvisoDias; padrão de fábrica 30)
  const limite = hojeDiaCivil(agora, dias + 1);
  return { inicioHoje, limite, inicioHojeInstante: inicioHojeBR(agora) };
}

/**
 * `where` de cada aviso. Documento = qualquer documento com vencimento OU o seguro. `quitados` (D-43): o IPVA e o
 * licenciamento com a conta paga (documentosQuitados), que não avisam mais. `perto`: os veículos a poucos quilômetros da
 * revisão (veiculosPertoDaRevisao). A mesma regra da linha: lib/veiculos/revisao-aviso.
 */
export function whereAviso(aviso: AvisoVeiculo, agora = new Date(), dias = VEICULO_AVISO_DIAS_PADRAO, quitados: string[] = [], perto: string[] = [], comAvaria: string[] = []): Prisma.VeiculoWhereInput | null {
  const { inicioHoje, limite } = datasAviso(agora, dias);
  const revisaoVencida: Prisma.VeiculoWhereInput[] = [{ proximaRevisaoData: { lt: inicioHoje } }, { quilometragemAtual: { gte: prisma.veiculo.fields.proximaRevisaoKm } }];
  const doc = (dataVencimento: Prisma.DateTimeFilter) => ({ documentos: { some: { dataVencimento, ...(quitados.length && { id: { notIn: quitados } }) } } });
  switch (aviso) {
    case "doc_vencido":
      return { OR: [doc({ lt: inicioHoje }), { seguroVencimento: { lt: inicioHoje } }] };
    case "doc_vencendo":
      return { OR: [doc({ gte: inicioHoje, lt: limite }), { seguroVencimento: { gte: inicioHoje, lt: limite } }] };
    case "documentos":
      return { OR: [doc({ lt: limite }), { seguroVencimento: { lt: limite } }] };
    case "revisao_vencida":
      // Pela data OU pela quilometragem já alcançada
      return { OR: revisaoVencida };
    case "revisao_proxima":
      // A que já venceu, pela data ou pela quilometragem, é "vencida" (o selo da linha), não "próxima"
      return { AND: [
        { OR: [{ proximaRevisaoData: null }, { proximaRevisaoData: { gte: inicioHoje } }] },
        { OR: [{ quilometragemAtual: null }, { proximaRevisaoKm: null }, { quilometragemAtual: { lt: prisma.veiculo.fields.proximaRevisaoKm } }] },
        { OR: [{ proximaRevisaoData: { lt: limite } }, { id: { in: perto } }] },
      ] };
    case "revisao":
      return { OR: [...revisaoVencida, { proximaRevisaoData: { lt: limite } }, { id: { in: perto } }] };
    case "avaria":
      // O item do checklist com alerta que nenhum checklist mais novo desfez (lib/veiculos/avarias-server)
      return { id: { in: comAvaria } };
    case "sem_checklist":
      // Mesma regra do alerta "Checklists pendentes": veículo em uso sem checklist que valha no período (FR 4: a
      // frequência do modelo; o diário vale hoje, o semanal a semana…). Checklist inativado não conta.
      return { status: { not: "INATIVO" }, checklists: { none: whereChecklistNoPeriodo(chaveDiaBR(agora)) } };
    default:
      return null;
  }
}

export function whereStatus(status: FiltrosVeiculos["status"]): Prisma.VeiculoWhereInput | null {
  if (status === "ativo") return { status: { not: "INATIVO" } };
  if (status === "disponivel") return { status: "ATIVO" };
  if (status === "manutencao") return { status: "MANUTENCAO" };
  if (status === "inativo") return { status: "INATIVO" };
  return null;
}

/** Busca: placa com/sem hífen, modelo, marca, renavam, chassi, responsável, equipe. */
function whereBusca(q: string, semAcento: Prisma.VeiculoWhereInput[] = []): Prisma.VeiculoWhereInput | null {
  if (!q) return null;
  const contem = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const placa = q.replace(/[^a-z0-9]/gi, "");
  const variantesPlaca = [...new Set([q, placa, placa.length > 3 ? `${placa.slice(0, 3)}-${placa.slice(3)}` : ""].filter(Boolean))];
  return {
    OR: [
      ...variantesPlaca.map((v) => ({ placa: contem(v) })),
      { modelo: contem(q) }, { marca: contem(q) }, { renavam: contem(q) }, { chassi: contem(q) },
      { responsavel: { nome: contem(q) } }, { equipe: { nome: contem(q) } },
      ...semAcento,
    ],
  };
}

/** Monta o `where`. `ignorar` reaproveita o escopo sem um filtro (contadores dos chips). */
export function montarWhereVeiculos(
  empresaId: string, f: FiltrosVeiculos, ignorar: Partial<Record<"status" | "aviso", boolean>> = {}, dias = VEICULO_AVISO_DIAS_PADRAO,
  semAcento: Prisma.VeiculoWhereInput[] = [], quitados: string[] = [], perto: string[] = [], comAvaria: string[] = [],
): Prisma.VeiculoWhereInput {
  const and: Prisma.VeiculoWhereInput[] = [{ empresaId }];
  const st = ignorar.status ? null : whereStatus(f.status);
  if (st) and.push(st);
  if (f.tipos.length) and.push({ tipo: { in: f.tipos as any } });
  const av = ignorar.aviso ? null : whereAviso(f.aviso, new Date(), dias, quitados, perto, comAvaria);
  if (av) and.push(av);
  const b = whereBusca(f.q, semAcento);
  if (b) and.push(b);
  return { AND: and };
}

export function montarOrderByVeiculos(f: FiltrosVeiculos): Prisma.VeiculoOrderByWithRelationInput[] {
  const d = f.dir;
  const fim: Prisma.VeiculoOrderByWithRelationInput[] = [{ placa: "asc" }, { id: "asc" }];
  switch (f.ordem) {
    case "modelo":
      return [{ modelo: d }, { marca: { sort: d, nulls: "last" } }, ...fim];
    case "marca":
      return [{ marca: { sort: d, nulls: "last" } }, { modelo: d }, ...fim];
    case "tipo":
      return [{ tipo: d }, ...fim];
    case "status":
      return [{ status: d }, ...fim];
    case "responsavel":
      return [{ responsavel: { nome: d } }, { equipe: { nome: d } }, ...fim];
    case "renavam":
      return [{ renavam: { sort: d, nulls: "last" } }, ...fim];
    case "criadoEm":
      return [{ criadoEm: d }, ...fim];
    case "ano":
      return [{ ano: { sort: d, nulls: "last" } }, { anoModelo: { sort: d, nulls: "last" } }, ...fim];
    case "revisao":
      return [{ proximaRevisaoData: { sort: d, nulls: "last" } }, ...fim];
    default:
      return [{ placa: d }, { id: "asc" }];
  }
}
