import { requirePortalSession, getPortalBranding } from "@/lib/portal-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { acessoPedidoNoPortal } from "@/lib/pedido-cliente/portal-server";
import { temObrasNoPortal } from "@/lib/projetos/portal-server";

export const dynamic = "force-dynamic";

export default async function PortalProtegidoLayout({ children }: { children: React.ReactNode }) {
  const sessao = await requirePortalSession();
  const [branding, pedido, obras] = await Promise.all([getPortalBranding(sessao.user.empresaId), acessoPedidoNoPortal(sessao.user), temObrasNoPortal(sessao.user).catch(() => false)]);

  return (
    <PortalShell
      contatoNome={sessao.user.name ?? "Cliente"}
      clienteNome={sessao.user.clienteNome}
      branding={branding}
      permissoes={sessao.user.permissoes ?? {}}
      pedidoCompra={pedido.pode}
      obras={obras}
    >
      {children}
    </PortalShell>
  );
}
