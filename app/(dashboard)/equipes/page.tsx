import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { enderecoDaGaveta } from "@/lib/equipes/endereco";
import { lerFiltrosEquipes, montarOrderByEquipes, whereEquipes } from "@/lib/equipes/listagem";
import { fotosDasEquipes } from "@/lib/equipes/foto";
import { EquipesListaClient, type EquipeLinha } from "./equipes-lista-client";

export const metadata: Metadata = { title: "Equipes" };

/**
 * Equipes, com item próprio no menu e lista, como no Field. Montar (arrastar pessoas, definir o líder, criar) continua
 * sendo a gaveta, que abre daqui e de Colaboradores. Os endereços antigos das abas de pessoas seguem para Colaboradores.
 */
export default async function EquipesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  if (sp.aba === "campo" || sp.aba === "administrativa") redirect(enderecoDaGaveta(sp));
  const session = await exigirSessao();
  const { empresaId, permissoes, role } = session.user;
  if (!pode(permissoes, "equipes", "visualizar", role)) redirect("/sem-permissao");

  const f = lerFiltrosEquipes(sp);
  const where: Prisma.EquipeWhereInput = whereEquipes(empresaId, f);
  const [equipes, total, ativas, inativas] = await Promise.all([
    prisma.equipe.findMany({
      where, orderBy: montarOrderByEquipes(f), skip: (f.pagina - 1) * f.porPagina, take: f.porPagina,
      select: {
        id: true, nome: true, cor: true, status: true, criadoEm: true,
        lider: { select: { nome: true } },
        membros: { where: { ativo: true }, select: { nome: true }, orderBy: { nome: "asc" } },
        veiculos: { where: { status: { not: "INATIVO" } }, select: { placa: true }, orderBy: { placa: "asc" } },
      },
    }),
    prisma.equipe.count({ where }),
    // Os números da faixa: a mesma pesquisa da lista, em cada situação
    prisma.equipe.count({ where: whereEquipes(empresaId, { ...f, status: "ativa" }) }),
    prisma.equipe.count({ where: whereEquipes(empresaId, { ...f, status: "inativa" }) }),
  ]);
  const fotos = await fotosDasEquipes(equipes.map((e) => e.id));
  const itens: EquipeLinha[] = equipes.map((e) => ({
    id: e.id, nome: e.nome, cor: e.cor, ativa: e.status === "ATIVA", foto: fotos.get(e.id) ?? null, lider: e.lider?.nome ?? null,
    membros: e.membros.map((m) => m.nome), veiculos: e.veiculos.map((v) => v.placa), criadoEm: e.criadoEm.toISOString(),
  }));

  return <EquipesListaClient itens={itens} total={total} filtros={f} resumo={{ ativas, inativas }} podeGerenciar={pode(permissoes, "equipes", "gerenciar", role)} />;
}
