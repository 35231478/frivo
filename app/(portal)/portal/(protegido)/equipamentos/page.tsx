import type { Metadata } from "next";
import { requirePortalSession, exigePermissao, getPortalBranding } from "@/lib/portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { EquipamentosPortal, type FiltroEquipamentos } from "@/components/portal/equipamentos-portal";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { temModulo } from "@/lib/modulos/servidor";
import { hojeISO } from "@/lib/pmoc";
import { equipamentosQuePrecisamDeAtencao } from "@/lib/ocorrencias/portal-server";
import { AtencaoPortal } from "@/components/portal/atencao-portal";

export const metadata: Metadata = { title: "Portal — Equipamentos" };
export const dynamic = "force-dynamic";

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 100) : undefined);

/**
 * Os equipamentos do cliente em LISTA (a tabela compartilhada do sistema; no celular, lista compacta): foto, nome,
 * local, tipo, marca, capacidade, série, última e próxima manutenção e a situação. Sem QR gerado na tela: o QR que vale
 * é o da etiqueta que o escritório emite (aqui aparece só o código da etiqueta, quando existe).
 */
export default async function PortalEquipamentos(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const sessao = await requirePortalSession();
  const sp = (await props?.searchParams) ?? {};
  const inicial: FiltroEquipamentos = { q: texto(sp.q), local: texto(sp.local), tipo: texto(sp.tipo), situacao: texto(sp.situacao), agrupar: texto(sp.agrupar), lotes: texto(sp.lotes) };
  if (!exigePermissao(sessao, "verEquipamentos")) return <SemAcesso />;
  // Loja de Módulos: Equipamentos desligado na empresa = a seção não está disponível
  if (!(await temModulo(sessao.user.empresaId, "equipamentos"))) return <PortalDesligado secao />;
  const [equipamentos, branding, precisamAtencao] = await Promise.all([
    equipamentosDoPortal(sessao.user), getPortalBranding(sessao.user.empresaId), equipamentosQuePrecisamDeAtencao(sessao.user),
  ]);
  return (
    <div className="space-y-6">
      {/* só o título: a frase de subtítulo saiu (padrão visual: rótulos, sem frase) */}
      <PortalTitulo titulo="Equipamentos" />
      {/* A34: os parados e em atenção ainda abertos, todos (no início, só os primeiros) */}
      <AtencaoPortal itens={precisamAtencao} />
      <EquipamentosPortal equipamentos={equipamentos} empresaNome={branding.empresaNome} hoje={hojeISO()} inicial={inicial} />
    </div>
  );
}
