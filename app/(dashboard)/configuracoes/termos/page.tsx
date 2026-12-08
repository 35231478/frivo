import { redirect } from "next/navigation";
import { hrefAbaConfig } from "@/lib/navegacao/configuracoes";

/** Link antigo: Termos de referência saiu do menu (Edione, 07/12); leva ao grupo onde ficava (Comercial e financeiro). */
export default function Page() {
  redirect(hrefAbaConfig("comercial"));
}
