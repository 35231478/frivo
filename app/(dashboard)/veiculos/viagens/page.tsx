import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { podeExportar } from "@/lib/acoes-massa/acoes";
import { um, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { carregarViagens, veiculosDoFiltro } from "@/lib/viagens/lista-server";
import { carregarConferencia, podeConferir } from "@/lib/viagens/conferencia-server";
import { hodometroLigado } from "@/lib/veiculos/hodometro-server";
import { ConferenciaHodometro, ViagensLista } from "@/components/veiculos/viagens-lista";

export const metadata: Metadata = { title: "Histórico de viagens" };

/**
 * Frota › Histórico de viagens. Entra quem vê Veículos (o portão da rota) e OS: cada viagem é o deslocamento de uma
 * OS, e "Ver só os próprios" vale aqui também.
 */
export default async function ViagensPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const [session, sp] = await Promise.all([exigirModuloNaPagina("veiculos"), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "veiculos", "visualizar", u.role) || !pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const periodo = lerPeriodo(sp);
  const conferencia = podeConferir(u) && (await hodometroLigado());
  if (conferencia && um(sp.ver) === "hodometro") {
    const [c, veiculos] = await Promise.all([carregarConferencia(u.empresaId, u, sp, periodo), veiculosDoFiltro(u.empresaId)]);
    return <ConferenciaHodometro {...c} veiculos={veiculos} periodo={periodoTela(periodo)} />;
  }
  const dados = await carregarViagens(u.empresaId, u, sp, periodo);
  return <ViagensLista {...dados} conferencia={conferencia} periodo={periodoTela(periodo)} exportar={podeExportar(u.permissoes, u.role, "veiculos")} />;
}
