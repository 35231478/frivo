import { redirect } from "next/navigation";
import { hrefAbaConfig } from "@/lib/navegacao/configuracoes";

/** Link antigo: Termos de referência saiu do menu (Edione, 07/12); leva à aba onde ficava. */
export default function Page() {
  redirect(hrefAbaConfig("operacionais"));
}
