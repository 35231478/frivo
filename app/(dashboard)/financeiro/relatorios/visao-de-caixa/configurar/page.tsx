import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { TITULO_CONFIGURAR } from "@/lib/financeiro/dre-config";
import { configDreDaEmpresa, podeConfigurarDre } from "@/lib/financeiro/dre-config-server";
import { ConfigurarDre } from "@/components/financeiro/configurar-dre";
import { TelaCheia } from "@/components/ui/tela-cheia";

export const metadata: Metadata = { title: TITULO_CONFIGURAR.caixa };

/** Configurar Visão de caixa: as linhas, os totais e o lugar de cada categoria. A permissão é a de editar o plano de categorias */
export default async function ConfigurarVisaoDeCaixaPage() {
  const u = (await exigirModuloNaPagina("financeiro")).user;
  if (!podeConfigurarDre(u)) redirect("/sem-permissao");
  const plano = await categoriasDaEmpresa(u.empresaId);
  return (
    <TelaCheia titulo={TITULO_CONFIGURAR.caixa} lista="/financeiro/relatorios/visao-de-caixa">
      <ConfigurarDre base="caixa" config={await configDreDaEmpresa(u.empresaId, "caixa", plano)} plano={plano} />
    </TelaCheia>
  );
}
