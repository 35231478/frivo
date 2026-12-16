import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { separacaoDaOs } from "@/lib/estoque/separacao-server";
import { DevolucaoOs } from "@/components/estoque/devolucao-os";

export const metadata: Metadata = { title: "Devolver material" };
export const dynamic = "force-dynamic";

/** Estoque › A devolver › OS (E4.3): devolver ao estoque a sobra (ou o reservado da OS cancelada). */
export default async function DevolucaoOsPage({ params }: { params: Promise<{ osId: string }> }) {
  const [{ osId }, session] = await Promise.all([params, exigirModuloNaPagina("estoque")]);
  const u = session!.user!;
  if (!pode(u.permissoes, "estoque", "separar", u.role)) redirect("/sem-permissao");
  // ES-02: OS fora do "Ver só os próprios" não abre (a rota de salvar responderia 404 no fim)
  if (!(await noEscopo(u, "ordem", osId))) notFound();
  const dados = await separacaoDaOs(u.empresaId, osId);
  if (!dados) notFound();
  return <DevolucaoOs inicial={dados} />;
}
