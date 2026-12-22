import { redirect } from "next/navigation";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/** Rota da seção: abre a tela na gaveta da página de Configurações (Acesso e contador, PR 4). */
export default function Page() {
  redirect(hrefSecaoConfig("contador"));
}
