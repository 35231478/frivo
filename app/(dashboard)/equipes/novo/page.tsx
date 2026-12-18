import { redirect } from "next/navigation";

/**
 * EQ-07 (decisão do Edione, 17/12): "Nova equipe" fica só no montador, na gaveta Equipes de Colaboradores.
 * O endereço antigo continua valendo: abre a gaveta.
 */
export default function NovaEquipePage() {
  redirect("/colaboradores?equipes=1");
}
