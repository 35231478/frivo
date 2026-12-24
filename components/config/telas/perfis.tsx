import { PerfisAcessoTela } from "@/components/cadastros/telas/perfis-acesso";

/** Cadastro padronizado (lib/cadastros): regras e travas em lib/cadastros/especificos.ts. */
export function TelaPerfis() {
  return <div data-tela-cadastro-lista><PerfisAcessoTela titulo="Perfis de acesso" /></div>;
}
