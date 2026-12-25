import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { ConfigurarLancamentoFolha } from "@/components/folha/configurar-lancamento-folha";
import { semInssPatronal } from "@/lib/folha/financeiro";
import { configDaFolha, encargosDaEmpresa } from "@/lib/folha/financeiro-server";
import { hrefFolhaDoMes } from "@/lib/folha/mes";
import { garantirModelosPadrao } from "@/lib/folha/server";

export const metadata: Metadata = { title: "Configurar a folha do mês" };

const AJUDA = "Cada item marcado vira conta a pagar ao gerar a folha do mês; o desmarcado aparece só como informação. "
  + "A prévia do mês ainda permite mudar cada conta.";

export default async function ConfigurarLancamentoPage() {
  const session = await exigirModuloNaPagina("folha");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "folha", u.role)) redirect("/sem-permissao");
  await garantirModelosPadrao(u.empresaId);
  const [{ config, padrao, regimeTributario }, encargos] = await Promise.all([configDaFolha(u.empresaId), encargosDaEmpresa(u.empresaId)]);
  return (
    <TelaCheia titulo="Configurar a folha do mês" dica={AJUDA} lista={hrefFolhaDoMes()}>
      <ConfigurarLancamentoFolha inicial={config} padrao={padrao} encargos={encargos} simples={semInssPatronal(regimeTributario)} />
    </TelaCheia>
  );
}
