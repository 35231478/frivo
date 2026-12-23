import { TiposEquipamentoTela } from "@/components/cadastros/telas/tipos-equipamento";

/** Cadastro padronizado (lib/cadastros): abas Ativos/Inativos/Todos, impacto, ações em massa. */
export function TelaTiposEquipamento() {
  // Cabeçalho de lista numa linha (título, busca, Filtros, Mais ações, Novo), como as listas do operacional
  return <div data-tela-cadastro-lista><TiposEquipamentoTela titulo="Tipos de equipamento" /></div>;
}
