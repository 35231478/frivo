import { auth } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { ConferenciaMudancaClient } from "@/components/implantacao/conferencia-mudanca";
import { carregarConferencia, PLANILHAS_DO_ITEM } from "@/lib/conferencia-mudanca/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { pode, type Permissoes } from "@/lib/permissoes";

/** Configurações › Empresa › Conferência da mudança: os totais em dinheiro só para quem vê o financeiro */
export async function TelaConferenciaMudanca() {
  const u = (await auth())!.user!;
  const desligados = await modulosDesligados(u.empresaId);
  const dados = await carregarConferencia(u.empresaId, {
    dinheiro: pode(u.permissoes as Permissoes, "financeiro", "visualizar", u.role), custo: usuarioVeCustoDeCompra(u), temModulo: (m) => empresaTemModulo(desligados, m),
  });
  return (
    <div>
      <PageHeader
        title="Conferência da mudança"
        description="O total do sistema anterior ao lado do total do Frivo"
        dica="Digite cada total como aparece no sistema anterior, no mesmo dia da exportação. O valor fica salvo ao sair do campo. A seta abre onde procurar a diferença."
        backHref="/configuracoes?aba=empresa"
      />
      <ConferenciaMudancaClient {...dados} planilhas={PLANILHAS_DO_ITEM} />
    </div>
  );
}
