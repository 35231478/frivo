import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { janela, lerPaginacao, paginaValida, TAMANHO_OPERACIONAL, um } from "@/lib/listagem";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { listarMemoria } from "@/lib/ia/memoria-server";
import { filtrarMemoria, lerAbaMemoria } from "@/lib/ia/memoria-lista";
import { MemoriaLista } from "@/components/ia/memoria-lista";

export const metadata: Metadata = { title: "Memória da empresa" };

/**
 * Configurações › Memória da empresa: as regras que a Frivo IA usa nos cartões, com quem confirmou, quando e o último
 * uso. Só "Configurações › Gerenciar", com o módulo Frivo IA ligado (o portão das rotas de módulo confere antes).
 */
export default async function MemoriaDaEmpresaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user: u } = await exigirSessao();
  if (!pode(u.permissoes, "configuracoes", "gerenciar", u.role)) redirect("/sem-permissao");

  const aba = lerAbaMemoria(um(sp.aba)), q = um(sp.q);
  const { linhas: todas, semTabela } = await listarMemoria(u.empresaId);
  const f = filtrarMemoria(todas, { q, tipos: um(sp.tipo), por: um(sp.por), aba, ordem: um(sp.ordem), dir: sp.dir === "desc" ? "desc" : "asc" });
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const pagina = paginaValida(pedida, porPagina, f.linhas.length), { skip, take } = janela(pagina, porPagina);
  const equipes = todas.some((l) => l.tipo === "equipe")
    ? await prisma.equipe.findMany({ where: { empresaId: u.empresaId, status: "ATIVA" }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }) : [];

  return (
    <MemoriaLista
      linhas={f.linhas.slice(skip, skip + take)} contagem={f.contagem} aba={aba} q={q} total={f.linhas.length} pagina={pagina} porPagina={porPagina}
      nenhuma={todas.length === 0} semTabela={semTabela} pessoas={[...new Set(todas.map((l) => l.por))].sort((a, b) => a.localeCompare(b, "pt-BR"))}
      equipes={equipes.map((e) => ({ value: e.id, label: rotuloEquipe(e.nome) }))}
    />
  );
}
