import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode, rotaInternaSegura } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { EquipeForm } from "@/components/forms/equipe-form";

export const metadata: Metadata = { title: "Nova equipe" };

/** `?de=`: a tela de onde a pessoa veio (só caminho deste sistema); voltar e salvar levam para lá */
export default async function NovaEquipePage({ searchParams }: { searchParams?: Promise<{ de?: string }> }) {
  const session = await auth();
  if (!pode(session?.user?.permissoes, "equipes", "gerenciar", session?.user?.role)) redirect("/colaboradores?equipes=1");
  const voltar = rotaInternaSegura((await searchParams)?.de) ?? "/colaboradores?equipes=1";
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title="Nova equipe" description="Monte uma equipe de campo" backHref={voltar} />
      <ProtegerSaida><EquipeForm voltarPara={voltar} /></ProtegerSaida>
    </div>
  );
}
