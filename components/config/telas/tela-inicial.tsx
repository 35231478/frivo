import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { telaInicialDaEmpresa } from "@/lib/inicio/servidor";
import { TelaInicialClient } from "@/components/config/tela-inicial-client";

/** Configurações › Conta › Tela inicial (o cartão só aparece para Configurações › gerenciar; o PUT confere de novo). */
export async function TelaTelaInicial() {
  const session = await auth();
  const u = session!.user!;
  const inicial = await telaInicialDaEmpresa(u.empresaId);
  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        title="Tela inicial"
        description="O que abre primeiro quando alguém entra no Frivo"
        dica="Vale para toda a empresa: no escritório (o sistema completo) e no app de campo (os técnicos). Cada pessoa pode escolher outra em Meu perfil › Preferências, e quem não tem acesso à tela escolhida abre a tela de sempre."
        backHref="/configuracoes?aba=empresa"
      />
      <TelaInicialClient inicial={inicial} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
