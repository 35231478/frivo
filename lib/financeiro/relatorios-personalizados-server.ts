import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { anoBR } from "@/lib/fuso";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { modulosDoCatalogo, relatoriosVisiveis, type GrupoRelatorios } from "@/lib/financeiro/relatorios";
import type { Permissoes } from "@/lib/permissoes";
import {
  MSG_PERSONALIZADO, acharRelatorio, hrefDoPersonalizado, paramsDoCatalogo, podeAlterarPersonalizado, relatorioDoHref, relatoriosPersonalizaveis,
  resumoDosFiltros, urlDoRelatorio, type LinhaPersonalizado, type PersonalizadoAberto,
} from "@/lib/financeiro/relatorios-personalizados";

/** Quem pede: a sessão (empresa, papel e permissões) */
export interface QuemPersonaliza { id: string; empresaId: string; role?: string | null; permissoes: Permissoes | null | undefined }

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; status: number; erro: string };

/** Os relatórios que esta pessoa pode abrir e personalizar (as mesmas regras da página Relatórios) */
export async function gruposPersonalizaveis(u: QuemPersonaliza): Promise<GrupoRelatorios[]> {
  // Todos os módulos que o catálogo exige (os mesmos da página Relatórios)
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  return relatoriosPersonalizaveis(relatoriosVisiveis(anoBR(), { permissoes: u.permissoes, role: u.role ?? undefined }, (m) => modulos[m] !== false, { livres: true }));
}

/** A aba Personalizados: os da empresa cujo relatório de base a pessoa pode abrir; o mais recente primeiro */
export async function listarPersonalizados(u: QuemPersonaliza): Promise<LinhaPersonalizado[]> {
  const g = await gruposPersonalizaveis(u);
  const linhas = await prisma.relatorioPersonalizado.findMany({
    where: { empresaId: u.empresaId },
    orderBy: [{ atualizadoEm: "desc" }, { id: "asc" }],
    select: { id: true, nome: true, url: true, periodoAtual: true, relatorioId: true, criadoPorId: true, atualizadoEm: true, criadoPor: { select: { nome: true } } },
  });
  return linhas.flatMap((l) => {
    const r = acharRelatorio(g, l.relatorioId);
    // Relatório que a pessoa não abre (permissão, módulo desligado) ou que saiu do catálogo: não aparece
    if (!r || !urlDoRelatorio(l.url, r)) return [];
    return [{
      id: l.id, nome: l.nome, url: l.url, href: hrefDoPersonalizado(l.url, l.id), periodoAtual: l.periodoAtual, relatorioId: l.relatorioId, relatorioNome: r.nome, grupo: r.grupo,
      resumo: resumoDosFiltros(l.url, l.periodoAtual, paramsDoCatalogo(r)),
      criadoPor: l.criadoPor?.nome ?? null, atualizadoEm: l.atualizadoEm.toISOString(), podeAlterar: podeAlterarPersonalizado(l, u),
    }];
  });
}

/** O personalizado aberto na tela do montador: só o da empresa e do mesmo relatório de base */
export async function personalizadoAberto(u: Pick<QuemPersonaliza, "empresaId" | "role"> & { id?: string }, id: string | undefined, relatorioId: string): Promise<PersonalizadoAberto | null> {
  if (!id || id.length > 60) return null;
  const l = await prisma.relatorioPersonalizado.findFirst({ where: { id, empresaId: u.empresaId, relatorioId }, select: { id: true, nome: true, periodoAtual: true, criadoPorId: true } });
  return l && { id: l.id, nome: l.nome, periodoAtual: l.periodoAtual, podeAlterar: podeAlterarPersonalizado(l, { id: u.id ?? "", role: u.role }) };
}

async function comMesmoNome(empresaId: string, nome: string, exceto?: string) {
  return prisma.relatorioPersonalizado.findFirst({
    where: { empresaId, nome: { equals: nome.trim(), mode: "insensitive" }, ...(exceto ? { id: { not: exceto } } : {}) },
    select: { id: true, criadoPorId: true },
  });
}

/**
 * Salvar filtros (no relatório aberto): o relatório de base é o do catálogo que tem esse endereço e que a pessoa abre.
 * Nome que já existe: 409, dizendo se a pessoa pode trocar os filtros dele; com `substituir`, troca (como no Conta
 * Azul, salvar de novo com o mesmo nome guarda os filtros novos).
 */
export async function criarPersonalizado(
  u: QuemPersonaliza, d: { nome: string; url: string; periodoAtual: boolean; substituir?: boolean },
): Promise<Resultado<{ id: string; substituido?: boolean }> | { ok: false; status: 409; erro: string; podeSubstituir: boolean }> {
  const r = relatorioDoHref(await gruposPersonalizaveis(u), d.url);
  if (!r) return { ok: false, status: 403, erro: MSG_PERSONALIZADO.semPermissao };
  if (!urlDoRelatorio(d.url, r)) return { ok: false, status: 400, erro: MSG_PERSONALIZADO.urlInvalida };
  const igual = await comMesmoNome(u.empresaId, d.nome);
  if (igual) {
    const pode = podeAlterarPersonalizado(igual, u);
    if (!d.substituir || !pode) return { ok: false, status: 409, erro: pode ? MSG_PERSONALIZADO.substituir : MSG_PERSONALIZADO.nomeRepetido, podeSubstituir: pode };
    await prisma.relatorioPersonalizado.updateMany({
      where: { id: igual.id, empresaId: u.empresaId },
      data: { relatorioId: r.id, url: d.url, periodoAtual: d.periodoAtual },
    });
    return { ok: true, id: igual.id, substituido: true };
  }
  const novo = await prisma.relatorioPersonalizado.create({
    data: { empresaId: u.empresaId, criadoPorId: u.id, nome: d.nome.trim(), relatorioId: r.id, url: d.url, periodoAtual: d.periodoAtual },
    select: { id: true },
  });
  return { ok: true, id: novo.id };
}

/** Renomear e/ou trocar os filtros (o endereço salvo). O relatório de base não muda. */
export async function alterarPersonalizado(
  u: QuemPersonaliza, id: string, d: { nome?: string; url?: string; periodoAtual?: boolean },
): Promise<Resultado> {
  const atual = await prisma.relatorioPersonalizado.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, relatorioId: true, criadoPorId: true } });
  if (!atual) return { ok: false, status: 404, erro: "Relatório personalizado não encontrado. Atualize a página." };
  if (!podeAlterarPersonalizado(atual, u)) return { ok: false, status: 403, erro: MSG_PERSONALIZADO.soQuemCriou };
  const r = acharRelatorio(await gruposPersonalizaveis(u), atual.relatorioId);
  if (!r) return { ok: false, status: 403, erro: MSG_PERSONALIZADO.semPermissao };
  if (d.url !== undefined && !urlDoRelatorio(d.url, r)) return { ok: false, status: 400, erro: MSG_PERSONALIZADO.urlInvalida };
  if (d.nome !== undefined && (await comMesmoNome(u.empresaId, d.nome, id))) return { ok: false, status: 409, erro: MSG_PERSONALIZADO.nomeRepetido };
  await prisma.relatorioPersonalizado.updateMany({
    where: { id, empresaId: u.empresaId },
    data: {
      ...(d.nome !== undefined ? { nome: d.nome.trim() } : {}),
      ...(d.url !== undefined ? { url: d.url } : {}),
      ...(d.url !== undefined && d.periodoAtual !== undefined ? { periodoAtual: d.periodoAtual } : {}),
    },
  });
  return { ok: true };
}

export async function excluirPersonalizado(u: QuemPersonaliza, id: string): Promise<Resultado> {
  const atual = await prisma.relatorioPersonalizado.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, criadoPorId: true } });
  if (!atual) return { ok: false, status: 404, erro: "Relatório personalizado não encontrado. Atualize a página." };
  if (!podeAlterarPersonalizado(atual, u)) return { ok: false, status: 403, erro: MSG_PERSONALIZADO.soQuemCriou };
  await prisma.relatorioPersonalizado.deleteMany({ where: { id, empresaId: u.empresaId } });
  return { ok: true };
}

/**
 * A sessão de quem usa as rotas dos personalizados. A permissão de cada pedido é a do relatório de base (conferida
 * acima, pelo catálogo); aqui só a sessão e o módulo Financeiro, o da página Relatórios.
 */
export async function quemPersonaliza(): Promise<{ u: QuemPersonaliza; resposta?: undefined } | { u?: undefined; resposta: NextResponse }> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.empresaId) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const barra = await exigirModuloNaApi(user.empresaId, "financeiro");
  if (barra) return { resposta: barra };
  return { u: { id: user.id, empresaId: user.empresaId, role: user.role, permissoes: user.permissoes } };
}
