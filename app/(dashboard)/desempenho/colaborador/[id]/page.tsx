import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeNoDesempenho } from "@/lib/desempenho/pagina";
import { competenciaAtual, ehCompetencia } from "@/lib/desempenho/regras";
import { FichaDesempenho } from "@/components/desempenho/ficha-client";

export const metadata: Metadata = { title: "Desempenho · Ficha" };
export const dynamic = "force-dynamic";

/** Ficha do colaborador no mês (escore, composição, faixa, bônus projetado). */
export default async function FichaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  // Loja de Módulos: a empresa que desligou o Desempenho não abre a tela (redireciona e explica)
  await exigirModuloNaPagina("desempenho");
  const pode = podeNoDesempenho(await exigirSessao());
  if (!pode.visualizar) redirect("/sem-permissao");
  const [{ id }, { mes }] = await Promise.all([params, searchParams]);
  const atual = competenciaAtual();
  return <FichaDesempenho tecnicoId={id} mesInicial={ehCompetencia(mes) && mes <= atual ? mes : atual} mesAtual={atual} />;
}
