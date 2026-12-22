import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { dadosConfigOcorrencias } from "@/lib/ocorrencias/config-server";
import { PageHeader } from "@/components/ui/page-header";
import { OcorrenciasConfigClient } from "@/components/config/ocorrencias-client";

/** Configurações › Operacionais › Ocorrências (A34). Gravar exige Configurações › gerenciar. */
export async function TelaOcorrencias() {
  const session = await auth();
  const u = session!.user!;
  const inicial = await dadosConfigOcorrencias(u.empresaId);
  return (
    <div className="max-w-5xl mx-auto">
      <PageHeader
        title="Pendências técnicas"
        description="Quem trata equipamento parado, em atenção, reclamação e impedimento, e os lembretes"
        dica="A pendência abre sozinha quando o técnico conclui a visita com o equipamento em Atenção ou Parado, ou quando a visita não pode ser concluída. Só recebe quem tem a permissão do tipo (Perfis de acesso › Pendências técnicas)."
        backHref="/configuracoes/operacionais"
      />
      <OcorrenciasConfigClient inicial={inicial} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
