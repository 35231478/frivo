import { redirect } from "next/navigation";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/**
 * Perfis de acesso têm uma porta só: a gaveta de Configurações › Usuários e acesso (EQ-06, decisão do Edione em 17/12).
 * Link antigo e favorito abrem a mesma tela lá; quem não pode abrir a gaveta cai no /sem-permissao da página de Configurações.
 */
export default function Page() {
  redirect(hrefSecaoConfig("perfis"));
}
