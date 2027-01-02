import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { PageHeader } from "@/components/ui/page-header";
import { OrcamentoPadroesClient } from "@/components/config/orcamento-padroes-client";
import { ContratoAvisoConfig } from "@/components/config/contrato-aviso-config";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { PrecoCustoConfig } from "@/components/config/preco-custo-config";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { custoHoraDaEquipe, lerConfigPreco } from "@/lib/ia/orcamento/preco-server";

/** Configurações › Operacionais › Orçamentos e propostas (padrões do orçamento novo). */
export async function TelaOrcamento() {
  const session = await auth();
  const u = session!.user!;
  // O aviso do fim da vigência (rota própria: /api/configuracoes/contratos), só com o módulo Contratos ligado
  const avisoContrato = (await temModulo(u.empresaId, "contratos")) ? await diasAvisoContratoDaEmpresa(u.empresaId) : null;
  const cfg = await prisma.configuracao.upsert({
    where: { empresaId: u.empresaId },
    create: { empresaId: u.empresaId },
    update: {},
    select: {
      orcamentoValidadeDias: true, orcamentoGarantiaServico: true, orcamentoGarantiaPecas: true,
      orcamentoNaoIncluso: true, orcamentoNormas: true,
      orcamentoMostrarMateriais: true, orcamentoCobrancaMateriais: true, pedidoClienteDiasAlerta: true,
      pedidoLembretesAtivo: true, pedidoLembretesDias: true, orcamentoPendenciaDias: true,
      // CF-07: o ISS do orçamento e "Quando o orçamento é aprovado" vieram das Preferências para cá
      issAliquota: true, aprovacaoGeraOs: true, aprovacaoGeraCobranca: true, orcamentoPagamentoNoLink: true,
    },
  });
  // Os custos da formação de preço, só para quem pode ver custo de compra: valem no cadastro do serviço e na lista da IA
  const [precoCusto, equipe] = usuarioVeCustoDeCompra(u) ? await Promise.all([lerConfigPreco(u.empresaId), custoHoraDaEquipe(u.empresaId)]) : [null, null];
  return (
    <div >
      <PageHeader
        title="Orçamentos e propostas"
        description="Padrões do orçamento novo"
        dica="Valores preenchidos em cada novo orçamento. Podem ser alterados em cada orçamento; os já criados não são afetados."
        backHref="/configuracoes/operacionais"
      />
      <OrcamentoPadroesClient inicial={{ ...cfg, issAliquota: Number(cfg.issAliquota ?? 0) }} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
      {avisoContrato !== null && <ContratoAvisoConfig inicial={avisoContrato} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />}
      {precoCusto && <PrecoCustoConfig inicial={precoCusto} custoHoraDaEquipe={equipe?.custoHora ?? null} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />}
    </div>
  );
}
