/**
 * A34 — OCORRÊNCIAS no servidor: a configuração da empresa e QUEM TRATA cada ocorrência.
 *
 * Quem trata vem da tabela "Quem trata" do tipo (Configurações › Ocorrências; sem linha, o padrão de fábrica):
 *  - PAPEL: Encarregado (o líder da equipe do técnico que atendeu), Gestor (quem tem a permissão de tratar o tipo no
 *    escritório) ou Administrador;
 *  - PESSOA: um usuário;
 *  - RESPONSAVEL_CLIENTE: o responsável técnico do cadastro do cliente (o login dele, pelo e-mail).
 * Só conta quem TEM a permissão "Ocorrências › Tratar <tipo>" (o administrador sempre tem). Sem ninguém, cai no
 * administrador (e a tela de Configurações avisa). Na etapa "A orçar", a regra pode pedir outro responsável; escalonada,
 * soma o papel do escalonamento.
 */
import { prisma } from "@/lib/prisma";
import { permissoesDoUsuario, type Permissoes } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { encarregadosDoTecnico } from "@/lib/chat/encarregado-servidor";
import {
  CONFIG_OCORRENCIAS_PADRAO, REGRA_PADRAO, TIPOS_OCORRENCIA, orcamentoComOutroResponsavel, regraDoTipo, tiposQuePodeTratar,
  type ConfigOcorrencias, type Papel, type RegraQuemTrata, type TipoOcorrencia,
} from "@/lib/ocorrencias/regras";

/* ───────── configuração ───────── */

export interface ConfigOcorrenciasServidor extends ConfigOcorrencias { ligadasEm: Date }

/** A configuração da empresa (sem linha: o padrão de fábrica, ligada desde sempre) */
export async function configOcorrencias(empresaId: string): Promise<ConfigOcorrenciasServidor> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: {
      ocorrenciasLigadas: true, ocorrenciasLigadasEm: true, ocorrenciasReincidenciaDias: true, ocorrenciasComissaoIndicacao: true,
      ocorrenciasLembreteOrcarDias: true, ocorrenciasLembreteEnviadoDias: true, ocorrenciasLembreteAprovadoDias: true, ocorrenciasLembreteRecusadoDias: true,
      ocorrenciasPortalAtencao: true, ocorrenciasPortalReclamacao: true,
    },
  });
  if (!c) return { ...CONFIG_OCORRENCIAS_PADRAO, ligadasEm: new Date(0) };
  return {
    ligadas: c.ocorrenciasLigadas, ligadasEm: c.ocorrenciasLigadasEm, reincidenciaDias: c.ocorrenciasReincidenciaDias,
    comissaoIndicacao: c.ocorrenciasComissaoIndicacao, portalAtencao: c.ocorrenciasPortalAtencao, portalReclamacao: c.ocorrenciasPortalReclamacao,
    lembretes: { A_ORCAR: c.ocorrenciasLembreteOrcarDias, ORCAMENTO_ENVIADO: c.ocorrenciasLembreteEnviadoDias, APROVADO: c.ocorrenciasLembreteAprovadoDias, RECUSADO: c.ocorrenciasLembreteRecusadoDias },
  };
}

/** Ligadas? (o atalho do menu, do portal e dos ganchos) */
export async function ocorrenciasLigadas(empresaId: string): Promise<boolean> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { ocorrenciasLigadas: true } });
  return c?.ocorrenciasLigadas ?? CONFIG_OCORRENCIAS_PADRAO.ligadas;
}

/** A regra de cada tipo: a gravada ou o padrão de fábrica */
export async function regrasDaEmpresa(empresaId: string): Promise<Record<TipoOcorrencia, RegraQuemTrata>> {
  const linhas = await prisma.ocorrenciaRegra.findMany({ where: { empresaId } });
  return Object.fromEntries(TIPOS_OCORRENCIA.map((t) => [t, regraDoTipo(linhas, t)])) as Record<TipoOcorrencia, RegraQuemTrata>;
}

/* ───────── as pessoas da empresa ───────── */

export interface PessoaDaEmpresa { id: string; nome: string; email: string; role: string; permissoes: Permissoes; tecnico: boolean; tipos: TipoOcorrencia[] }

/** Os usuários ativos da empresa com o que cada um trata (fora o dono do Frivo) */
export async function pessoasDaEmpresa(empresaId: string): Promise<PessoaDaEmpresa[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true, role: { not: "SUPER_ADMIN" } },
    select: { id: true, nome: true, email: true, role: true, perfilAcesso: { select: { permissoes: true, ativo: true } } },
    orderBy: { nome: "asc" },
  });
  const emails = usuarios.map((u) => u.email.trim().toLowerCase()).filter(Boolean);
  const tecnicos = emails.length ? await prisma.tecnico.findMany({ where: { empresaId, ativo: true, email: { in: emails, mode: "insensitive" } }, select: { id: true, email: true } }) : [];
  const tecnicoDe = new Map(tecnicos.map((t) => [(t.email ?? "").trim().toLowerCase(), t.id]));
  return usuarios.map((u) => {
    const permissoes = permissoesDoUsuario(u);
    const tecnicoId = tecnicoDe.get(u.email.trim().toLowerCase()) ?? null;
    return { id: u.id, nome: u.nome, email: u.email.trim(), role: u.role, permissoes, tecnico: emModoTecnico({ role: u.role, permissoes, tecnicoId }), tipos: tiposQuePodeTratar(permissoes, u.role) };
  });
}

/** O contexto de quem trata UMA ocorrência: o técnico que atendeu (o encarregado vem dele) e o cliente */
export interface ContextoQuemTrata { empresaId: string; tipo: TipoOcorrencia; tecnicoId: string | null; clienteId: string | null }

/** Os usuários de um papel, antes do filtro da permissão */
async function doPapel(papel: Papel, c: ContextoQuemTrata, pessoas: PessoaDaEmpresa[]): Promise<string[]> {
  if (papel === "ADMINISTRADOR") return pessoas.filter((p) => p.role === "ADMIN").map((p) => p.id);
  if (papel === "GESTOR") return pessoas.filter((p) => !p.tecnico && p.tipos.includes(c.tipo)).map((p) => p.id);
  return (await encarregadosDoTecnico(c.empresaId, c.tecnicoId)).map((e) => e.usuarioId);
}

/** O responsável técnico do cadastro do cliente, pelo login (e-mail) */
async function responsavelDoCliente(c: ContextoQuemTrata): Promise<string[]> {
  if (!c.clienteId) return [];
  const cli = await prisma.cliente.findFirst({ where: { id: c.clienteId, empresaId: c.empresaId }, select: { responsavelTecnico: { select: { email: true, ativo: true } } } });
  const email = cli?.responsavelTecnico?.ativo ? (cli.responsavelTecnico.email ?? "").trim() : "";
  if (!email) return [];
  const u = await prisma.usuario.findFirst({ where: { empresaId: c.empresaId, ativo: true, email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  return u ? [u.id] : [];
}

export interface QuemTrata {
  /** Os usuários que tratam agora (nunca vazio quando há administrador) */
  usuarios: string[];
  /** Ninguém com a permissão: caiu no administrador */
  caiuNoAdministrador: boolean;
}

/**
 * Quem trata a ocorrência AGORA: a regra do tipo (ou a da etapa de orçamento, na etapa "A orçar") e, escalonada, o
 * papel do escalonamento junto. Só quem tem a permissão do tipo; sem ninguém, os administradores.
 */
export async function quemTrata(
  c: ContextoQuemTrata, regra: RegraQuemTrata, o: { etapa: string | null; escalonada: boolean }, pessoas?: PessoaDaEmpresa[],
): Promise<QuemTrata> {
  const todos = pessoas ?? (await pessoasDaEmpresa(c.empresaId));
  const comPermissao = new Set(todos.filter((p) => p.tipos.includes(c.tipo)).map((p) => p.id));
  const ids = new Set<string>();
  const somar = (l: string[]) => l.filter((id) => comPermissao.has(id)).forEach((id) => ids.add(id));

  if (orcamentoComOutroResponsavel(regra, o.etapa)) {
    somar(regra.orcamentoResponsavel === "PESSOA" ? [regra.orcamentoUsuarioId!] : await doPapel(regra.orcamentoPapel!, c, todos));
  } else if (regra.responsavel === "PESSOA") {
    somar(regra.usuarioId ? [regra.usuarioId] : []);
  } else if (regra.responsavel === "RESPONSAVEL_CLIENTE") {
    somar(await responsavelDoCliente(c));
  } else {
    somar(await doPapel(regra.papel ?? REGRA_PADRAO[c.tipo].papel!, c, todos));
  }
  if (o.escalonada && regra.escalonaPapel) somar(await doPapel(regra.escalonaPapel, c, todos));

  if (ids.size) return { usuarios: [...ids], caiuNoAdministrador: false };
  return { usuarios: todos.filter((p) => p.role === "ADMIN").map((p) => p.id), caiuNoAdministrador: true };
}

/**
 * O aviso da tela de Configurações: para cada tipo, o responsável principal da regra cai no administrador? (o
 * Encarregado conta os líderes de equipe da empresa com login; o responsável do cliente depende de cada cliente)
 */
export async function avisosQuemTrata(empresaId: string, regras: Record<TipoOcorrencia, RegraQuemTrata>): Promise<Partial<Record<TipoOcorrencia, string>>> {
  const pessoas = await pessoasDaEmpresa(empresaId);
  const lideres = await prisma.equipe.findMany({ where: { empresaId, status: "ATIVA", liderId: { not: null } }, select: { lider: { select: { email: true, ativo: true } } } });
  const emailsLideres = new Set(lideres.filter((l) => l.lider?.ativo && l.lider.email).map((l) => l.lider!.email!.trim().toLowerCase()));
  const avisos: Partial<Record<TipoOcorrencia, string>> = {};
  for (const tipo of TIPOS_OCORRENCIA) {
    const r = regras[tipo];
    const pode = pessoas.filter((p) => p.tipos.includes(tipo));
    const naoAdmin = pode.filter((p) => p.role !== "ADMIN");
    let alguem: boolean;
    if (r.responsavel === "PESSOA") alguem = !!r.usuarioId && pode.some((p) => p.id === r.usuarioId);
    else if (r.responsavel === "RESPONSAVEL_CLIENTE") alguem = naoAdmin.length > 0;
    else if (r.papel === "ENCARREGADO") alguem = pode.some((p) => emailsLideres.has(p.email.toLowerCase()));
    else if (r.papel === "GESTOR") alguem = naoAdmin.some((p) => !p.tecnico);
    else alguem = true;
    if (!alguem) {
      avisos[tipo] = r.responsavel === "RESPONSAVEL_CLIENTE"
        ? "Ninguém além do administrador tem a permissão deste tipo: sem ela, o responsável do cliente não recebe e cai no administrador."
        : "Ninguém do responsável escolhido tem a permissão deste tipo: cai no administrador.";
    }
  }
  return avisos;
}
