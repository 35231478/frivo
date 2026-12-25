import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { PageHeader } from "@/components/ui/page-header";
import { configDaEmpresa, vencimentoDoSalario } from "@/lib/reembolso/servidor";
import { DespesasReembolsoClient } from "@/components/config/despesas-reembolso-client";
import { comCentroConfigurado } from "@/lib/reembolso/config";
import { rotuloDoCentro } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

/**
 * Configurações › Financeiras › Despesas de campo e reembolso: a política das despesas (limite por categoria, exige OS,
 * exige foto) e QUANDO reembolsar. Ver: Financeiro › Visualizar; mudar: Financeiro › Fluxo de caixa (quem aprova).
 */
export async function TelaDespesasReembolso() {
  const session = await auth();
  const u = session!.user!;
  const [config, folha, ativos] = await Promise.all([
    configDaEmpresa(u.empresaId),
    vencimentoDoSalario(u.empresaId),
    centrosDaEmpresa(u.empresaId, prisma, { soAtivos: true }).then((l) => l.map((c) => ({ id: c.id, nome: rotuloDoCentro(c) }))),
  ]);
  // C-6: o centro configurado que foi inativado continua valendo nos reembolsos; a lista o mostra, marcado, para a
  // pessoa ver e trocar (antes o seletor ficava em "Nenhum" e enganava)
  const configurado = config.centroCustoId && !ativos.some((c) => c.id === config.centroCustoId)
    ? await prisma.centroCusto.findFirst({ where: { id: config.centroCustoId, empresaId: u.empresaId }, select: { id: true, nome: true, codigo: true } })
    : null;
  const centros = comCentroConfigurado(ativos, configurado && { id: configurado.id, nome: rotuloDoCentro(configurado) });
  return (
    <div >
      <PageHeader
        title="Despesas de campo e reembolso"
        description="Limites, o que é obrigatório e quando o colaborador recebe"
        dica="Sem nada configurado: sem limites, foto do cupom obrigatória e reembolso no dia do salário. O reembolso vira conta a pagar própria, separada da folha."
        backHref="/configuracoes/financeiras"
      />
      <DespesasReembolsoClient inicial={config} folha={folha} podeVerFolha={pode(u.permissoes, "financeiro", "folha", u.role)} centros={centros} hoje={chaveHojeBR()} podeEditar={pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)} />
    </div>
  );
}
