import { requirePortalSession, getPortalBranding } from "@/lib/portal-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { acessoPedidoNoPortal } from "@/lib/pedido-cliente/portal-server";
import { temObrasNoPortal } from "@/lib/projetos/portal-server";
import { modulosDoPortal } from "@/lib/portal/modulos-server";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { podeGerirPessoas } from "@/lib/portal/pessoas-server";

export const dynamic = "force-dynamic";

export default async function PortalProtegidoLayout({ children }: { children: React.ReactNode }) {
  const sessao = await requirePortalSession();
  const [branding, pedido, obras, modulos, pessoas] = await Promise.all([
    getPortalBranding(sessao.user.empresaId), acessoPedidoNoPortal(sessao.user), temObrasNoPortal(sessao.user).catch(() => false),
    modulosDoPortal(sessao.user.empresaId), podeGerirPessoas(sessao.user).catch(() => false),
  ]);

  return (
    <PortalShell
      contatoNome={sessao.user.name ?? "Cliente"}
      clienteNome={sessao.user.clienteNome}
      branding={branding}
      permissoes={sessao.user.permissoes ?? {}}
      pedidoCompra={pedido.pode}
      obras={obras}
      modulos={modulos}
      pessoas={pessoas}
    >
      {/* Loja de Módulos: portal desligado pela empresa = a mensagem clara no lugar de qualquer tela */}
      {modulos.portal ? children : <PortalDesligado />}
    </PortalShell>
  );
}
