import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeNoDesempenho } from "@/lib/desempenho/pagina";
import { ConfiguracaoDesempenho } from "@/components/desempenho/configuracao-client";

export const metadata: Metadata = { title: "Desempenho · Configuração" };
export const dynamic = "force-dynamic";

/** Configuração do Desempenho: só para quem tem "Desempenho › Gerenciar". */
export default async function ConfiguracaoPage() {
  // Loja de Módulos: a empresa que desligou o Desempenho não abre a tela (redireciona e explica)
  await exigirModuloNaPagina("desempenho");
  const pode = podeNoDesempenho(await exigirSessao());
  if (!pode.visualizar || !pode.gerenciar) redirect("/sem-permissao");
  return <ConfiguracaoDesempenho pode={pode} />;
}
