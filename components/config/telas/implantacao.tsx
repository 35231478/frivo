import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { auth } from "@/lib/auth";
import { carregarImplantacao } from "@/lib/implantacao/servidor";
import { PageHeader } from "@/components/ui/page-header";
import { PainelImplantacao } from "@/components/implantacao/painel-implantacao";
import { listarLotes } from "@/lib/importacao/lotes";
import { pode, type Permissoes } from "@/lib/permissoes";

/**
 * Configurações › Conta › Implantação — sempre disponível (para novas importações depois de pronto).
 * As contagens são do cadastro real da empresa da sessão; os atalhos respeitam permissão e módulos.
 * As importações (lotes) ficam dentro da etapa de cada planilha, com a prévia e o desfazer (a tela já pede Configurações › Gerenciar).
 */
export async function TelaImplantacao() {
  const session = await auth();
  const empresaId = session!.user!.empresaId;
  // Virada: os totais em R$ para conferir com o sistema anterior, só para quem vê o financeiro
  const conferencia = pode(session!.user!.permissoes as Permissoes, "financeiro", "visualizar", session!.user!.role);
  const [{ etapas, progresso }, lotes] = await Promise.all([carregarImplantacao(empresaId, { conferencia }), listarLotes(empresaId).catch((e) => {
    // Sem as tabelas dos lotes (SQL ainda não aplicado) a Implantação continua abrindo, só sem a lista
    console.error("[implantacao] lotes", e);
    return [];
  })]);
  return (
    <div >
      <PageHeader
        title="Implantação"
        description="O passo a passo para começar a usar o Frivo"
        dica="Siga a ordem: as planilhas se ligam (cliente pelo CNPJ/CPF, colaborador pelo CPF). Cada etapa mostra o que já está cadastrado e abre os modelos e o desfazer das importações."
        backHref="/configuracoes?aba=empresa"
        actions={<Link href={hrefSecaoConfig("conferencia-mudanca")} scroll={false} className="btn-secondary inline-flex items-center gap-2 text-sm" data-abrir-conferencia><ClipboardCheck className="w-4 h-4" aria-hidden /> Conferência da mudança</Link>}
      />
      <PainelImplantacao etapas={etapas} progresso={progresso} lotes={lotes} />
    </div>
  );
}
