import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { higienizacaoSalva } from "@/lib/relatorio-os/modelos";
import { listarModelos } from "@/lib/relatorio-os/modelos-empresa-server";
import { PageHeader } from "@/components/ui/page-header";
import { ImpressaoOsClient } from "@/components/config/impressao-os-client";

/** Configurações › Operacionais › Impressão da OS (rota protegida por Configurações › visualizar). */
export async function TelaImpressaoOs() {
  const session = await auth();
  const u = session!.user!;
  // R4: os tipos de OS ativos (com o modelo do relatório da atividade) e o padrão da higienização da empresa
  const [config, especialidades, tiposOs, cfg, modelosEmpresa] = await Promise.all([
    getConfigRelatorio(u.empresaId), mostrarEspecialidades(u.empresaId),
    prisma.tipoOs.findMany({ where: { empresaId: u.empresaId, ativo: true }, select: { id: true, nome: true, modeloRelatorio: true, relatorioFotosPorEquipamento: true, relatorioModeloId: true }, orderBy: { nome: "asc" } }),
    prisma.configuracao.findUnique({ where: { empresaId: u.empresaId }, select: { relatorioHigienizacao: true } }),
    listarModelos(u.empresaId),
  ]);
  return (
    <div >
      <PageHeader
        title="Impressão da OS"
        description="Seções do relatório da OS"
        dica="Define o que é impresso no relatório da OS e o que é exibido ao cliente ou apenas à equipe interna."
        backHref="/configuracoes/operacionais"
      />
      <ImpressaoOsClient
        inicial={config} especialidadesInicial={especialidades} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
        tiposOs={tiposOs} modelosEmpresa={modelosEmpresa} higienizacaoInicial={higienizacaoSalva(cfg?.relatorioHigienizacao)}
      />
    </div>
  );
}
