import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";
import { CategoriasProdutoTela } from "@/components/cadastros/telas/categorias-produto";

/** Cadastro padronizado (lib/cadastros): permissões em registro.ts (ler: qualquer usuário; gravar: Configurações › gerenciar). */
export function TelaCategoriasProduto({ voltar }: { voltar?: string }) {
  return (
    <TelaCadastroApoio titulo="Categorias de produto" descricao="Grupos de produtos para listas, filtros e contagens" voltar={voltar}>
      <CategoriasProdutoTela />
    </TelaCadastroApoio>
  );
}
