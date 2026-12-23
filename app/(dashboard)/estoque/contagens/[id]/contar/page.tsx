import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { Contar } from "@/components/estoque/contagem/contar";

export const metadata: Metadata = { title: "Quantidades do inventário" };
export const dynamic = "force-dynamic";

/** As quantidades do inventário (tabela no computador, um a um no celular): só quem foi escolhido para contar, com Estoque › Contar. Os dados vêm da API (às cegas). */
export default async function ContarPage({ params }: { params: Promise<{ id: string }> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "estoque", "contar", u.role)) redirect("/sem-permissao");
  const { id } = await params;
  const c = await prisma.contagemEstoque.findFirst({ where: { id, empresaId: u.empresaId, responsavelId: u.id }, select: { id: true } });
  if (!c) notFound();
  return <Contar contagemId={c.id} voltar="/estoque/contagens" podeCancelar={pode(u.permissoes, "estoque", "aprovarContagem", u.role)} />;
}
