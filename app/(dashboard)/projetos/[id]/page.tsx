import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { carregarProjeto, opcoesDoProjeto } from "@/lib/projetos/servidor";
import { osDaObra } from "@/lib/projetos/os-server";
import { ProjetoTela } from "@/components/projetos/projeto-tela";

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const { id } = await params;
  const { aba } = await searchParams;
  // O middleware já exige Projetos › Visualizar para /projetos/*; editar e excluir são conferidos na tela e no servidor
  const session = await exigirModuloNaPagina("projetos");
  const empresaId = session.user!.empresaId;
  const [projeto, opcoes] = await Promise.all([carregarProjeto(empresaId, id), opcoesDoProjeto(empresaId)]);
  if (!projeto) notFound();
  // PR B: as OS da obra (a aba, as próximas e as atrasadas do Resumo)
  const os = await osDaObra(empresaId, projeto.id);
  return (
    <div className="max-w-6xl mx-auto">
      <ProjetoTela key={`${projeto.id}-${projeto.ativo}`} projeto={projeto} opcoes={opcoes} abaInicial={aba} os={os} />
    </div>
  );
}
