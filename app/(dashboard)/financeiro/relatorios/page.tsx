import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { anoBR } from "@/lib/fuso";
import { relatoriosVisiveis } from "@/lib/financeiro/relatorios";
import { RelatoriosView } from "@/components/financeiro/relatorios-view";
import { relatoriosPersonalizaveis } from "@/lib/financeiro/relatorios-personalizados";
import { listarPersonalizados } from "@/lib/financeiro/relatorios-personalizados-server";
import { agendaveisDe } from "@/lib/relatorios/agendador-server";

export const metadata: Metadata = { title: "Relatórios" };

/**
 * Relatórios (docs/financeiro/relatorios.md): a página única dos relatórios, como a do Conta Azul. Cada relatório só
 * aparece para quem pode abrir a tela dele (a mesma permissão da tela) e com o módulo dele ligado; quem não vê
 * nenhum vai para "sem permissão". Só a empresa de quem chama (cada destino confere de novo).
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const modulos = await mapaDeModulos(u.empresaId, ["financeiro", "estoque", "contratos", "relatorios"]);
  const grupos = relatoriosVisiveis(anoBR(), u, (m) => modulos[m] !== false);
  if (grupos.length === 0) redirect("/sem-permissao");
  // Lacunas do Conta Azul: a aba Personalizados (os salvos da empresa cujo relatório de base a pessoa abre)
  const personalizaveis = relatoriosPersonalizaveis(grupos);
  const personalizados = await listarPersonalizados({ id: u.id!, empresaId: u.empresaId, role: u.role, permissoes: u.permissoes }, personalizaveis);
  const { aba } = await searchParams;
  // O agendador abre para quem vê algum relatório que ele sabe mandar por e-mail
  const agendador = agendaveisDe(u, (m) => modulos[m] !== false).length > 0;
  return (
    <RelatoriosView
      grupos={grupos}
      agendador={agendador}
      personalizaveis={personalizaveis}
      personalizados={personalizados}
      abaInicial={aba === "personalizados" || aba === "favoritos" ? aba : "padrao"}
    />
  );
}
