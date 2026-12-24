import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { TITULO_VISAO_GIRO, visaoGiroDaUrl } from "@/lib/estoque/relatorios-estoque";
import { giroDaEmpresa } from "@/lib/estoque/relatorios-estoque-server";
import { GiroAbcView } from "@/components/estoque/giro-abc-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ visao?: string }> }): Promise<Metadata> {
  return { title: TITULO_VISAO_GIRO[visaoGiroDaUrl((await searchParams).visao)] };
}

/**
 * Giro de estoque e curva ABC (Relatórios › Estoque; Frente E, item 12): o consumo, o giro, a cobertura e a classe de
 * cada produto no período. Estoque › visualizar e quem pode ver custo (o técnico não vê); só a empresa de quem chama.
 */
export default async function GiroAbcPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("estoque");
  const u = session.user;
  if (!pode(u.permissoes, "estoque", "visualizar", u.role) || !usuarioVeCustoDeCompra(u)) redirect("/sem-permissao");
  const r = await giroDaEmpresa(u.empresaId, sp);
  const visao = visaoGiroDaUrl(sp.visao);
  return <><NomeNaTrilha id="giro-abc" nome={TITULO_VISAO_GIRO[visao]} /><GiroAbcView visao={visao} periodo={r.periodo} classe={r.classe} linhas={r.linhas} dias={r.dias} total={r.total} classes={r.classes} /></>;
}
