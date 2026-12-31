import { SCRIPT_INSTALACAO } from "@/lib/pwa/instalacao";

/** O script que guarda o pedido de instalação do navegador (lib/pwa/instalacao), antes de qualquer outro JavaScript */
export function GuardarInstalacao() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT_INSTALACAO }} />;
}
