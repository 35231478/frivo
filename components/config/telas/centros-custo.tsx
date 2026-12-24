import { CentrosCustoTela } from "@/components/cadastros/telas/centros-custo";

/** Cadastro padronizado (lib/cadastros): permissões em registro.ts (ler: qualquer usuário; gravar: Configurações › gerenciar). */
export function TelaCentrosCusto() {
  return <div data-tela-cadastro-lista><CentrosCustoTela titulo="Centros de custo" /></div>;
}
