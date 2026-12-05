import { redirect } from "next/navigation";
import { enderecoDaGaveta } from "@/lib/equipes/endereco";

/**
 * Decisão D19 (auditoria 05/12, E12): as equipes moram na gaveta "Equipes" da tela de Colaboradores.
 * O endereço antigo da lista continua valendo: abre Colaboradores com a gaveta aberta e leva a busca.
 * Equipes inativas, veículos e observações ficam na gaveta e na ficha de cada equipe.
 */
export default async function EquipesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(enderecoDaGaveta(await searchParams));
}
