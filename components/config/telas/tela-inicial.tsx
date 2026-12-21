import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { telaInicialDaEmpresa } from "@/lib/inicio/servidor";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { CONTEXTOS_INICIO, OPCOES_TELA_INICIAL } from "@/lib/inicio/tela-inicial";
import { TelaInicialClient } from "@/components/config/tela-inicial-client";

/** Configurações › Conta › Tela inicial (o cartão só aparece para Configurações › gerenciar; o PUT confere de novo). */
export async function TelaTelaInicial() {
  const session = await auth();
  const u = session!.user!;
  const [inicial, desligados] = await Promise.all([telaInicialDaEmpresa(u.empresaId), modulosDesligados(u.empresaId)]);
  // A tela de um módulo desligado na empresa (Frivo IA sem contratar, Estoque desligado) não é oferecida; a escolha já
  // gravada continua à vista para não sumir da tela sem aviso
  const ocultas = CONTEXTOS_INICIO.flatMap((c) => OPCOES_TELA_INICIAL[c])
    .filter((o) => o.modulo && !empresaTemModulo(desligados, o.modulo) && o.id !== inicial.escritorio && o.id !== inicial.campo)
    .map((o) => o.id);
  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        title="Tela inicial"
        description="O que abre primeiro quando alguém entra no Frivo"
        dica="Vale para toda a empresa: no escritório (o sistema completo) e no app de campo (os técnicos). Cada pessoa pode escolher outra em Meu perfil › Preferências, e quem não tem acesso à tela escolhida abre a tela de sempre."
        backHref="/configuracoes?aba=empresa"
      />
      <TelaInicialClient inicial={inicial} ocultas={ocultas} podeEditar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
