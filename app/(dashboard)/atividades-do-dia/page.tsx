import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { dadosOperacao } from "@/lib/dashboard/visao-geral-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { hojeBR } from "@/lib/periodo";
import { SecaoOperacao } from "@/components/dashboard/operacao-dia";

export const metadata: Metadata = { title: "Atividades do dia" };

/** Operações › Atividades do dia (como no Field): a "Operação do dia" do Início em tela própria. OS › Visualizar. */
export default async function AtividadesDoDiaPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const [d, agenda] = await Promise.all([dadosOperacao(u.empresaId, u, lerDia(sp.dia) ?? hojeBR()), temModulo(u.empresaId, "calendario")]);
  return (
    <div className="space-y-4" data-pagina-atividades-do-dia>
      <h1 className="page-title">Atividades do dia</h1>
      <SecaoOperacao d={d} verCalendario={agenda && pode(u.permissoes, "calendario", "visualizar", u.role)} base="/atividades-do-dia" />
    </div>
  );
}
