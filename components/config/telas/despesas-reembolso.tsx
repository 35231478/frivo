import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { PageHeader } from "@/components/ui/page-header";
import { configDaEmpresa } from "@/lib/reembolso/servidor";
import { DespesasReembolsoClient } from "@/components/config/despesas-reembolso-client";
import { comCentroConfigurado } from "@/lib/reembolso/config";

/**
 * Configurações › Financeiras › Despesas de campo e reembolso: a política das despesas (limite por categoria, exige OS,
 * exige foto) e QUANDO reembolsar. Ver: Financeiro › Visualizar; mudar: Financeiro › Fluxo de caixa (quem aprova).
 */
export async function TelaDespesasReembolso() {
  const session = await auth();
  const u = session!.user!;
  const [config, ativos] = await Promise.all([
    configDaEmpresa(u.empresaId),
    prisma.centroCusto.findMany({ where: { empresaId: u.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
  ]);
  // C-6: o centro configurado que foi inativado continua valendo nos reembolsos; a lista o mostra, marcado, para a
  // pessoa ver e trocar (antes o seletor ficava em "Nenhum" e enganava)
  const configurado = config.centroCustoId && !ativos.some((c) => c.id === config.centroCustoId)
    ? await prisma.centroCusto.findFirst({ where: { id: config.centroCustoId, empresaId: u.empresaId }, select: { id: true, nome: true } })
    : null;
  const centros = comCentroConfigurado(ativos, configurado);
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Despesas de campo e reembolso"
        description="Limites, o que é obrigatório e quando o colaborador recebe"
        dica="Vale para as próximas despesas e aprovações. Sem nada configurado: sem limites, foto do cupom obrigatória e reembolso junto com o salário no 5º dia útil. Reembolso não é salário: a conta a pagar é do reembolso, separada da folha."
        backHref="/configuracoes/financeiras"
      />
      <DespesasReembolsoClient inicial={config} centros={centros} hoje={chaveHojeBR()} podeEditar={pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)} />
    </div>
  );
}
