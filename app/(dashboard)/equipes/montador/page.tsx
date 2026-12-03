import { redirect } from "next/navigation";

/**
 * Anotações 01/12 (C): montar as equipes passou para a gaveta "Equipes" da tela de Colaboradores (um lugar só).
 * O endereço antigo continua valendo: abre Colaboradores com a gaveta aberta.
 */
export default function MontadorEquipesPage() {
  redirect("/colaboradores?equipes=1");
}
