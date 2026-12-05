import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { configDoEnvio } from "@/lib/relatorio-envio/server";
import { PageHeader } from "@/components/ui/page-header";
import { EnvioRelatorioClient } from "@/components/config/envio-relatorio-client";

/** Configurações › Operacionais › Envio do relatório (leva 05/12, R2). Gravar exige Configurações › gerenciar. */
export async function TelaEnvioRelatorio() {
  const session = await auth();
  const u = session!.user!;
  const inicial = await configDoEnvio(u.empresaId);
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Envio do relatório"
        description="Quando o relatório vai ao cliente e a mensagem que acompanha o link"
        dica="Quem recebe: os contatos marcados para Ordens na aba Comunicação de cada cliente, pelo canal escolhido lá."
        backHref="/configuracoes/operacionais"
      />
      <EnvioRelatorioClient inicial={inicial} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
