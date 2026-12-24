import type { Metadata } from "next";
import { requirePortalSession, getPortalBranding } from "@/lib/portal-server";
import { PortalShell } from "@/components/portal/portal-shell";
import { acessoPedidoNoPortal } from "@/lib/pedido-cliente/portal-server";
import { temObrasNoPortal } from "@/lib/projetos/portal-server";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { orcamentosDoHistorico } from "@/lib/portal/orcamento-local-server";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { temResumoDeLocais } from "@/lib/portal/locais-server";
import { podeGerirPessoas } from "@/lib/portal/pessoas-server";
import { RenovarSessaoPortal } from "@/components/portal/renovar-sessao-portal";
import { getPortalSession } from "@/lib/auth-portal";
import { metadataDaEmpresa } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

/** G5: a aba e a prévia com o nome e o logo da empresa ("Portal — Agenda · Termofrio"), nunca o Frivo */
export async function generateMetadata(): Promise<Metadata> {
  const sessao = await getPortalSession().catch(() => null);
  const m = await metadataDaEmpresa(sessao?.user?.empresaId, { titulo: "Portal do cliente" });
  const empresa = typeof m.applicationName === "string" ? m.applicationName : null;
  return empresa ? { ...m, title: { default: `Portal do cliente · ${empresa}`, template: `%s · ${empresa}` } } : m;
}

export default async function PortalProtegidoLayout({ children }: { children: React.ReactNode }) {
  const sessao = await requirePortalSession();
  const [branding, pedido, obras, modulos, pessoas, locais] = await Promise.all([
    getPortalBranding(sessao.user.empresaId), acessoPedidoNoPortal(sessao.user), temObrasNoPortal(sessao.user).catch(() => false),
    modulosDoPortal(sessao.user.empresaId), podeGerirPessoas(sessao.user).catch(() => false), temResumoDeLocais(sessao.user).catch(() => false),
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
      locais={locais}
    >
      {/* SEG-15: cada visita renova os 7 dias da sessão (o máximo de 30 dias desde o login continua) */}
      <RenovarSessaoPortal />
      {/* Loja de Módulos: portal desligado pela empresa = a mensagem clara no lugar de qualquer tela */}
      {modulos.portal ? children : <PortalDesligado />}
    </PortalShell>
  );
}
