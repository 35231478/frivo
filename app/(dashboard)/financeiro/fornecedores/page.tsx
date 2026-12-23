import { redirect } from "next/navigation";

/**
 * Tela única (22/12, decisão do Edione): Fornecedores é a lista Clientes e fornecedores já na aba Fornecedores. O
 * endereço antigo continua valendo (menus, favoritos e links de outras telas).
 */
export default function FornecedoresPage() {
  redirect("/clientes?perfil=fornecedores");
}
