import type { Prisma } from "@prisma/client";
import { DIAS_AVISO_VALIDADE } from "@/lib/colaborador/documentos";
import { hojeDiaCivil } from "@/lib/fuso";
import { lerPaginacao, um, type ParamsUrl, TAMANHO_OPERACIONAL } from "@/lib/listagem";

/**
 * Filtros/ordenação/indicadores da listagem de colaboradores (server-side) — mesmo
 * modelo de Equipamentos e Veículos: URL = fonte da verdade; busca, filtros e
 * paginação rodam no banco.
 */

/**
 * O aviso de "documento a vencer" é UM número só: o mesmo da ficha do colaborador. A lista e a
 * ficha não podem discordar sobre o que já está em atenção.
 */
export const DIAS_AVISO_COLABORADOR = DIAS_AVISO_VALIDADE;
export const LABELS_STATUS_COLABORADOR: Record<string, string> = { ATIVO: "Ativo", INATIVO: "Inativo", FERIAS: "Férias", AFASTADO: "Afastado" };

export const LABELS_FUNCAO: Record<string, string> = {
  TECNICO_CAMPO: "Técnico de campo",
  RESPONSAVEL_TECNICO: "Responsável técnico",
  ADMINISTRATIVO: "Administrativo",
  MOTORISTA: "Motorista",
  OUTRO: "Outro",
};
/** Funções que contam como "técnico" (o link antigo ?aviso=tecnicos vira estas no filtro Função). */
export const FUNCOES_TECNICAS = ["TECNICO_CAMPO", "RESPONSAVEL_TECNICO"];

export type OrdemColaboradores = "nome" | "cargo" | "admissao" | "demissao" | "email" | "cpf" | "status" | "atividades";
const ORDENS: OrdemColaboradores[] = ["nome", "cargo", "admissao", "demissao", "email", "cpf", "status", "atividades"];
export type AvisoColaborador = "" | "sem_equipe" | "ausente" | "doc_vencido" | "doc_vencendo" | "sem_notificacoes";
const AVISOS: AvisoColaborador[] = ["sem_equipe", "ausente", "doc_vencido", "doc_vencendo", "sem_notificacoes"];

export interface FiltrosColaboradores {
  q: string;
  /** "inativo" = inativados sem demissão; "demitido" = com data de demissão (Demitir, como no Field) */
  status: "ativo" | "inativo" | "demitido" | "todos";
  funcoes: string[];
  cargo: string;
  equipe: string;
  aviso: AvisoColaborador;
  ordem: OrdemColaboradores;
  dir: "asc" | "desc";
  pagina: number;
  porPagina: number;
  /** Perfil com "Ocultar CPF, RG e documentos": a busca não acha pelo CPF e os avisos de documento não filtram */
  semDadosPessoais?: boolean;
}

export function lerFiltrosColaboradores(sp: ParamsUrl): FiltrosColaboradores {
  const status = um(sp.status);
  const aviso = um(sp.aviso) as AvisoColaborador;
  const ordem = um(sp.ordem) as OrdemColaboradores;
  // EQ-09: "Técnicos" saiu da Situação e ficou só na Função; o link antigo ?aviso=tecnicos marca as funções técnicas
  const funcoes = um(sp.funcoes).split(",").filter((t) => t in LABELS_FUNCAO);
  if (um(sp.aviso) === "tecnicos") for (const t of FUNCOES_TECNICAS) if (!funcoes.includes(t)) funcoes.push(t);
  return {
    q: um(sp.q).trim().slice(0, 80) || um(sp.busca).trim().slice(0, 80), // "?busca=" era o parâmetro da lista anterior
    // Padrão: só ativos. Link antigo "?inativos=1" continua mostrando todos
    status: status === "inativo" || status === "demitido" || status === "todos" ? status : um(sp.inativos) === "1" ? "todos" : "ativo",
    funcoes,
    cargo: um(sp.cargo),
    equipe: um(sp.equipe),
    aviso: AVISOS.includes(aviso) ? aviso : "",
    ordem: ORDENS.includes(ordem) ? ordem : "nome",
    dir: um(sp.dir) === "desc" ? "desc" : "asc",
    ...lerPaginacao(sp, TAMANHO_OPERACIONAL),
  };
}

export function datasAvisoColaborador(agora = new Date()) {
  // Vencimento de documento é dia civil: vence depois do dia de Brasília
  const inicioHoje = hojeDiaCivil(agora);
  const limite = hojeDiaCivil(agora, DIAS_AVISO_COLABORADOR + 1);
  return { inicioHoje, limite };
}

/** Sem equipe = não é membro nem líder de nenhuma equipe ATIVA. */
export const WHERE_SEM_EQUIPE: Prisma.TecnicoWhereInput = {
  equipesMembro: { none: { status: "ATIVA" } },
  equipesLideradas: { none: { status: "ATIVA" } },
};

/**
 * `semNotificacao`: os colaboradores com aviso obrigatório e sem notificações no celular (lib/push/sem-notificacoes-
 * server) — calculado fora (não é uma coluna); sem a lista, o aviso não acha ninguém.
 */
export function whereAvisoColaborador(aviso: AvisoColaborador, agora = new Date(), semNotificacao: readonly string[] = []): Prisma.TecnicoWhereInput | null {
  const { inicioHoje, limite } = datasAvisoColaborador(agora);
  switch (aviso) {
    case "sem_notificacoes": return { id: { in: [...semNotificacao] } };
    case "sem_equipe": return WHERE_SEM_EQUIPE;
    case "ausente": return { statusColaborador: { in: ["FERIAS", "AFASTADO"] } };
    // `excluidoEm: null`: documento excluído não conta como vencido. A exclusão guarda o rastro no
    // banco, mas quem foi apagado não pode mais marcar o colaborador na lista.
    case "doc_vencido": return { documentos: { some: { excluidoEm: null, dataVencimento: { lt: inicioHoje } } } };
    case "doc_vencendo": return { documentos: { some: { excluidoEm: null, dataVencimento: { gte: inicioHoje, lt: limite } } } };
    default: return null;
  }
}

function whereBusca(q: string, semAcento: Prisma.TecnicoWhereInput[] = [], semCpf = false): Prisma.TecnicoWhereInput | null {
  if (!q) return null;
  const contem = { contains: q, mode: "insensitive" as const };
  const digitos = q.replace(/\D/g, "");
  return {
    OR: [
      { nome: contem }, { email: contem }, { cargo: { nome: contem } }, { crea: contem },
      { especialidades: { has: q } },
      ...semAcento,
      ...(digitos.length >= 3 ? [...(semCpf ? [] : [{ cpf: { contains: digitos } }, { cpf: contem }]), { telefone: { contains: digitos } }, { telefone: contem }] : []),
    ],
  };
}

/** O filtro de situação: o demitido não aparece entre os inativos (tem filtro próprio, como no Field) */
export const WHERE_STATUS_COLABORADOR: Record<Exclude<FiltrosColaboradores["status"], "todos">, Prisma.TecnicoWhereInput> = {
  ativo: { ativo: true },
  inativo: { ativo: false, dataDemissao: null },
  demitido: { dataDemissao: { not: null } },
};

export function montarWhereColaboradores(
  empresaId: string, f: FiltrosColaboradores, ignorar: Partial<Record<"status" | "aviso", boolean>> = {}, semNotificacao: readonly string[] = [],
  semAcento: Prisma.TecnicoWhereInput[] = [],
): Prisma.TecnicoWhereInput {
  const and: Prisma.TecnicoWhereInput[] = [{ empresaId }];
  if (!ignorar.status && f.status !== "todos") and.push(WHERE_STATUS_COLABORADOR[f.status]);
  if (f.funcoes.length) and.push({ tipo: { in: f.funcoes as any } });
  if (f.cargo) and.push({ cargoId: f.cargo });
  if (f.equipe) and.push({ OR: [{ equipesMembro: { some: { id: f.equipe } } }, { equipesLideradas: { some: { id: f.equipe } } }] });
  const av = ignorar.aviso || (f.semDadosPessoais && f.aviso.startsWith("doc_")) ? null : whereAvisoColaborador(f.aviso, new Date(), semNotificacao);
  if (av) and.push(av);
  const b = whereBusca(f.q, semAcento, f.semDadosPessoais);
  if (b) and.push(b);
  return { AND: and };
}

export function montarOrderByColaboradores(f: FiltrosColaboradores): Prisma.TecnicoOrderByWithRelationInput[] {
  const d = f.dir;
  const fim: Prisma.TecnicoOrderByWithRelationInput[] = [{ nome: "asc" }, { id: "asc" }];
  if (f.ordem === "cargo") return [{ cargo: { nome: d } }, ...fim];
  if (f.ordem === "admissao") return [{ dataAdmissao: { sort: d, nulls: "last" } }, ...fim];
  if (f.ordem === "demissao") return [{ dataDemissao: { sort: d, nulls: "last" } }, ...fim];
  if (f.ordem === "email") return [{ email: { sort: d, nulls: "last" } }, ...fim];
  // Perfil com "Ocultar CPF, RG e documentos": nem a ordem conta algo do CPF
  if (f.ordem === "cpf" && !f.semDadosPessoais) return [{ cpf: d }, ...fim];
  if (f.ordem === "status") return [{ ativo: d === "asc" ? "desc" : "asc" }, { statusColaborador: d }, ...fim];
  if (f.ordem === "atividades") return [{ atividadesOs: { _count: d } }, ...fim];
  return [{ nome: d }, { id: "asc" }];
}
