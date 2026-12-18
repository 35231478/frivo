import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { conferenciaDaContagem, ErroContagem, pessoasQueContam } from "@/lib/estoque/contagem-server";
import { Conferencia } from "@/components/estoque/contagem/conferencia";

export const metadata: Metadata = { title: "Conferência da contagem" };
export const dynamic = "force-dynamic";

/** A conferência da contagem (Estoque › Aprovar contagem): só as diferenças, com valor; aprovar, recontar, cancelar. */
export default async function ConferenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "estoque", "aprovarContagem", u.role)) redirect("/sem-permissao");
  const { id } = await params;
  try {
    const c = await conferenciaDaContagem({ empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes as Permissoes }, id);
    // ES-09: a aberta troca quem conta; o seletor é o mesmo do "Nova contagem"
    const pessoas = c.situacao === "ABERTA" ? await pessoasQueContam(u.empresaId) : [];
    return <Conferencia dados={JSON.parse(JSON.stringify(c))} pessoas={pessoas} souQuemConta={c.responsavelId === u.id && pode(u.permissoes, "estoque", "contar", u.role)} />;
  } catch (e) {
    if (e instanceof ErroContagem && e.status === 404) notFound();
    throw e;
  }
}
