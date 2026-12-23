import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { anoBR } from "@/lib/fuso";
import { podeConfigurarDre } from "@/lib/financeiro/dre-config-server";
import { TIPOS_PERSONALIZADO } from "@/lib/relatorios/tipos-personalizado";
import { modulosDoCatalogo, podeAbrirRelatorio, relatoriosVisiveis } from "@/lib/financeiro/relatorios";
import { RelatoriosView } from "@/components/financeiro/relatorios-view";
import { agendaveisDe } from "@/lib/relatorios/agendador-server";
import { relatoriosPersonalizaveis } from "@/lib/financeiro/relatorios-personalizados";
import { listarPersonalizados } from "@/lib/financeiro/relatorios-personalizados-server";

export const metadata: Metadata = { title: "Relatórios" };

/**
 * Relatórios (docs/financeiro/relatorios.md): a página única dos relatórios, como a do Conta Azul. Cada relatório só
 * aparece para quem pode abrir a tela dele (a mesma permissão da tela) e com o módulo dele ligado; quem não vê
 * nenhum vai para "sem permissão". Só a empresa de quem chama (cada destino confere de novo).
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  const grupos = relatoriosVisiveis(anoBR(), u, (m) => modulos[m] !== false);
  if (grupos.length === 0) redirect("/sem-permissao");
  // O agendador abre para quem vê algum relatório que ele sabe mandar por e-mail
  const agendador = agendaveisDe(u, (m) => modulos[m] !== false).length > 0;
  // Lacunas do Conta Azul: a aba Personalizados (os salvos da empresa cujo relatório de base a pessoa abre)
  const personalizados = await listarPersonalizados({ id: u.id!, empresaId: u.empresaId, role: u.role, permissoes: u.permissoes }, relatoriosPersonalizaveis(grupos));
  const { aba } = await searchParams;
  return (
    <RelatoriosView
      grupos={grupos}
      agendador={agendador}
      novo={TIPOS_PERSONALIZADO.some((t) => podeAbrirRelatorio(t.id, u, (m) => modulos[m] !== false))}
      configura={podeConfigurarDre(u)}
      personalizados={personalizados}
      abaInicial={aba === "personalizados" || aba === "favoritos" ? aba : "padrao"}
    />
  );
}
