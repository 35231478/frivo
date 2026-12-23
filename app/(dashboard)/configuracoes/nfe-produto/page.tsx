import { redirect } from "next/navigation";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/**
 * Link direto: abre a tela "NF-e de produto" na gaveta da página de Configurações. A aba da NF-e pedida (?aba=regras,
 * das pendências da emissão) segue como ?nfe=, porque o ?aba= de lá é a aba das Configurações (caçada FC3-9).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { aba } = await searchParams;
  redirect(`${hrefSecaoConfig("nfe-produto")}${aba && /^[a-z]+$/.test(aba) ? `&nfe=${aba}` : ""}`);
}
