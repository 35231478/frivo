import { TiposOsTela } from "@/components/cadastros/telas/tipos-os";

/** Cadastro padronizado (lib/cadastros): permissões em registro.ts (ler: qualquer usuário; gravar: Configurações › gerenciar). */
export function TelaTiposOs() {
  // Cabeçalho de lista numa linha (título, busca, Filtros, Mais ações, Novo), como as listas do operacional
  return <div data-tela-cadastro-lista><TiposOsTela titulo="Tipos de OS" /></div>;
}
