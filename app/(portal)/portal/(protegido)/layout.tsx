import { requirePortalSession, getPortalBranding } from "@/lib/portal-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { acessoPedidoNoPortal } from "@/lib/pedido-cliente/portal-server";
import { temObrasNoPortal } from "@/lib/projetos/portal-server";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { orcamentosDoHistorico } from "@/lib/portal/orcamento-local-server";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { podeGerirPessoas } from "@/lib/portal/pessoas-server";
import { RenovarSessaoPortal } from "@/components/portal/renovar-sessao-portal";

export const dynamic = "force-dynamic";

export default async function PortalProtegidoLayout({ children }: { children: React.ReactNode }) {
  const sessao = await requirePortalSession();
  const [branding, pedido, obras, modulos, pessoas] = await Promise.all([
    getPortalBranding(sessao.user.empresaId), acessoPedidoNoPortal(sessao.user), temObrasNoPortal(sessao.user).catch(() => false),
    modulosDoPortal(sessao.user.empresaId), podeGerirPessoas(sessao.user).catch(() => false),
  ]);
  // PC2-14: a aba Orçamentos segue a regra da tela (o Usuário de local, só com "Aprovar orçamento do local" ligado)
  const orcamentos = modulos.orcamentos
    ? (await orcamentosDoHistorico(sessao.user, !!permissoesComModulos(sessao.user.permissoes, modulos).verValores).catch(() => null)) !== null
    : false;

  return (
    <PortalShell
      contatoNome={sessao.user.name ?? "Cliente"}
      clienteNome={sessao.user.clienteNome}
      branding={branding}
      permissoes={sessao.user.permissoes ?? {}}
      pedidoCompra={pedido.pode}
      obras={obras}
      orcamentos={orcamentos}
      modulos={modulos}
      pessoas={pessoas}
    >
      {/* SEG-15: cada visita renova os 7 dias da sessão (o máximo de 30 dias desde o login continua) */}
      <RenovarSessaoPortal />
      {/* Loja de Módulos: portal desligado pela empresa = a mensagem clara no lugar de qualquer tela */}
      {modulos.portal ? children : <PortalDesligado />}
    </PortalShell>
  );
}
