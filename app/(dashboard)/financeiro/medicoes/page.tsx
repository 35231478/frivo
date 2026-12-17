import { redirect } from "next/navigation";
import { destinoMedicoesAntigo } from "@/lib/faturamento/fatura-detalhe";

// Faturar o mês (PR3): o menu Medições saiu. O endereço antigo sem filtro vai para a aba Faturas de Contas a receber;
// com filtro (links da central de notas, do sino, favoritos) vai para a lista de faturas com o mesmo filtro.
// Os endereços de dentro (/financeiro/medicoes/...) redirecionam no next.config.ts.
export default async function MedicoesAntigoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(destinoMedicoesAntigo(await searchParams));
}
