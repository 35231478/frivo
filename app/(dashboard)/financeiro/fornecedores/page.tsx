import { redirect } from "next/navigation";

/**
 * Tela única (22/12, decisão do Edione): Fornecedores é a lista Clientes e fornecedores já na aba Fornecedores. O
 * endereço antigo continua valendo (menus, favoritos e links de outras telas), com o nome pesquisado no topo (?q=).
 */
export default async function FornecedoresPage({ searchParams }: { searchParams?: Promise<{ q?: string }> } = {}) {
  const { q } = (await searchParams) ?? {};
  redirect(`/clientes?${new URLSearchParams({ perfil: "fornecedores", ...(q ? { busca: q } : {}) })}`);
}
