import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { configDoRetorno } from "@/lib/retornos/config-servidor";
import { PageHeader } from "@/components/ui/page-header";
import { RetornosConfigClient } from "@/components/config/retornos-config-client";

/** Configurações › Operação › Retorno programado: dias de aviso e mensagem. Gravar exige Configurações › gerenciar. */
export async function TelaRetornos() {
  const session = await auth();
  const u = session!.user!;
  const inicial = await configDoRetorno(u.empresaId);
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Retorno programado"
        description="A próxima manutenção do cliente sem contrato: quando avisa e a mensagem ao cliente"
        dica="É um aviso, não uma OS: não entra na agenda, na lista de OS nem no faturamento."
        backHref="/configuracoes/operacionais"
      />
      <RetornosConfigClient inicial={inicial} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
