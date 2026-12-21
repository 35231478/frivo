import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeNoDesempenho } from "@/lib/desempenho/pagina";
import { RevisaoDesempenho } from "@/components/desempenho/revisao-client";

export const metadata: Metadata = { title: "Desempenho · A revisar" };
export const dynamic = "force-dynamic";

/** Lista "A revisar": só para quem tem "Desempenho › Revisar penalidades". */
export default async function RevisaoPage() {
  // Loja de Módulos: a empresa que desligou o Desempenho não abre a tela (redireciona e explica)
  await exigirModuloNaPagina("desempenho");
  const pode = podeNoDesempenho(await exigirSessao());
  if (!pode.visualizar || !pode.revisar) redirect("/sem-permissao");
  return <RevisaoDesempenho pode={pode} />;
}
