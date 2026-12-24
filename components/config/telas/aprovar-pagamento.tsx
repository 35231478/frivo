import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/page-header";
import { AprovarPagamentoConfig } from "@/components/config/aprovar-pagamento-config";
import { STATUS_A_APROVAR } from "@/lib/financeiro/aprovacao-pagamento";
import { voltarParaAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";

/** Configurações › Comercial e financeiro › Aprovar pagamento: a exigência da empresa (desligada por padrão) */
export async function TelaAprovarPagamento() {
  const session = await auth();
  const u = session!.user!;
  await voltarParaAprovacao(u.empresaId);
  const [c, aguardando] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId: u.empresaId }, select: { pagarExigeAprovacao: true } }),
    // As que passam a esperar quando liga: em aberto e sem decisão
    prisma.contaPagar.count({ where: { empresaId: u.empresaId, status: { in: [...STATUS_A_APROVAR] }, aprovacao: null } }),
  ]);
  return (
    <div>
      <PageHeader
        title="Aprovar pagamento"
        description="Outra pessoa aprova a conta antes do pagamento"
        dica="Quem aprova precisa de Financeiro › Aprovar pagamento em Perfis de acesso. Ninguém aprova a conta que lançou. Mudar o valor, o fornecedor ou os dados de pagamento da aprovada pede nova aprovação."
        backHref="/configuracoes"
      />
      <AprovarPagamentoConfig inicial={{ exigir: c?.pagarExigeAprovacao ?? false }} aguardando={aguardando} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
