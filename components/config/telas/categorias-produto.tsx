import { CategoriasProdutoTela } from "@/components/cadastros/telas/categorias-produto";

/** Cadastro padronizado (lib/cadastros): permissões em registro.ts (ler: qualquer usuário; gravar: Configurações › gerenciar). */
export function TelaCategoriasProduto({ voltar }: { voltar?: string }) {
  return (
    <div data-tela-cadastro-lista>
      <CategoriasProdutoTela titulo="Categorias de produto" voltar={voltar} />
    </div>
  );
}
