import { auth } from "@/lib/auth";
import { limparVencidas, listarExportacoes } from "@/lib/exportacao/segundo-plano";
import { PageHeader } from "@/components/ui/page-header";
import { DICA_EXPORTAR, podeExportar } from "@/lib/exportacao/arquivos";
import { MSG_SO_ADMIN } from "@/lib/exportacao/acesso";
import { ExportarDadosClient } from "@/components/config/exportar-dados-client";

/**
 * Configurações › Conta › Empresa › Exportar dados — o backup portátil da empresa (só o administrador). Saída dos
 * dados (22/12): a exportação é gerada em segundo plano, o link vale 7 dias e cada download fica registrado. Quem
 * confere o papel e registra é a rota.
 */
export async function TelaExportarDados() {
  const session = await auth();
  const u = session!.user!;
  const admin = podeExportar(u.role);
  if (admin) await limparVencidas(u.empresaId);
  const historico = admin ? await listarExportacoes(u.empresaId) : [];
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Exportar dados"
        description="Cópia de todos os dados da empresa"
        dica={DICA_EXPORTAR}
        backHref="/configuracoes?aba=empresa"
      />
      {admin ? (
        <ExportarDadosClient inicial={historico} />
      ) : (
        <div className="card p-4 text-sm text-ink-muted" data-exportar-sem-permissao>{MSG_SO_ADMIN}</div>
      )}
    </div>
  );
}
