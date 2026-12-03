import type { Metadata } from "next";
import { requirePortalSession, exigePermissao, getPortalBranding } from "@/lib/portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { EquipamentosPortal } from "@/components/portal/equipamentos-portal";

export const metadata: Metadata = { title: "Portal — Equipamentos" };
export const dynamic = "force-dynamic";

/**
 * Os equipamentos do cliente em LISTA (a tabela compartilhada do sistema; no celular, lista compacta): foto, nome,
 * local, tipo, marca, capacidade, série, última e próxima manutenção e a situação. Sem QR gerado na tela: o QR que vale
 * é o da etiqueta que o escritório emite (aqui aparece só o código da etiqueta, quando existe).
 */
export default async function PortalEquipamentos() {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verEquipamentos")) return <SemAcesso />;
  const [equipamentos, branding] = await Promise.all([equipamentosDoPortal(sessao.user), getPortalBranding(sessao.user.empresaId)]);
  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Equipamentos" descricao="Situação, manutenções e histórico de cada equipamento." />
      <EquipamentosPortal equipamentos={equipamentos} empresaNome={branding.empresaNome} />
    </div>
  );
}
