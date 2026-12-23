import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { modulosDoOperacional, relatoriosDoOperacional } from "@/lib/relatorios/operacional";
import { RelatoriosOperacional } from "@/components/relatorios/relatorios-operacional";

export const metadata: Metadata = { title: "Relatórios" };

/**
 * Relatórios do operacional (como no Field). Cada relatório só aparece para quem pode abrir a tela dele e com o módulo
 * ligado; quem não abre nenhum vai para "sem permissão".
 */
export default async function RelatoriosOperacionalPage() {
  const session = await exigirSessao();
  const modulos = await mapaDeModulos(session.user.empresaId, modulosDoOperacional());
  const grupos = relatoriosDoOperacional(session.user, (m) => modulos[m] !== false);
  if (grupos.length === 0) redirect("/sem-permissao");
  return <RelatoriosOperacional grupos={grupos} />;
}
