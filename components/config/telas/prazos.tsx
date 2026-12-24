import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { diasAvisoVeiculoDaEmpresa } from "@/lib/veiculos/despesas-server";
import { ModelosPrazoTela } from "@/components/cadastros/telas/modelos-prazo";
import { PrazosAvisoClient } from "@/components/config/prazos-aviso-client";

/** Configurações › Operação › Etapas com prazo: os modelos de etapas e, embaixo, os prazos de aviso da empresa. */
export async function TelaPrazos() {
  const session = await auth();
  const u = session!.user!;
  const [avisos, veiculo] = await Promise.all([prazosAvisoDaEmpresa(u.empresaId), diasAvisoVeiculoDaEmpresa(u.empresaId)]);
  return (
    <div data-tela-cadastro-lista>
      <ModelosPrazoTela titulo="Etapas com prazo" />
      <PrazosAvisoClient inicial={{ ...avisos, veiculo }} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
