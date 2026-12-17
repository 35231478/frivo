import type { Metadata } from "next";
import { partesNovas } from "@/lib/publico/local";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, locaisDoPortal } from "@/lib/portal-server";
import { dentroDoLocal } from "@/lib/portal/escopo-local";
import { temModulo } from "@/lib/modulos/servidor";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { ReclamacaoForm } from "@/components/portal/reclamacao-form";

export const metadata: Metadata = { title: "Portal — Registrar reclamação" };
export const dynamic = "force-dynamic";

/**
 * A34 — "Registrar reclamação" no portal (quem abre chamados). Desligada em Configurações › Ocorrências › Portal do
 * cliente: a página volta para os chamados.
 */
export default async function ReclamacaoPage({ searchParams }: { searchParams: Promise<{ equipamento?: string }> }) {
  const { user } = await requirePortalSession();
  if (!user.permissoes?.abrirChamados || !(await reclamacaoNoPortal(user.empresaId))) redirect("/portal/chamados");
  const { equipamento: pedido } = await searchParams;
  const [unidades, equipamentos] = await Promise.all([
    // Acessos por local (#607): o Usuário de local só escolhe os locais dele
    locaisDoPortal(user, { soAtivos: true }),
    // Loja de Módulos: Equipamentos desligado = a reclamação entra sem escolher equipamento (o servidor também ignora)
    !(await temModulo(user.empresaId, "equipamentos")) ? Promise.resolve([]) : prisma.equipamento.findMany({
      where: { empresaId: user.empresaId, ativo: true, unidade: { clienteId: user.clienteId, ativo: true, ...dentroDoLocal(user) } },
      select: { id: true, nome: true, marca: true, modelo: true, tipo: true, capacidade: true, setor: true, localizacao: true, unidadeId: true, tipoEquipamento: { select: { nome: true } } },
      orderBy: [{ nome: "asc" }, { marca: "asc" }],
    }),
  ]);
  const escolhido = pedido ? equipamentos.find((e) => e.id === pedido) ?? null : null;
  return (
    <div className="space-y-6 max-w-3xl">
      <PortalTitulo
        voltar={escolhido ? { href: `/portal/equipamentos/${escolhido.id}`, rotulo: nomeDoEquipamento(escolhido) } : { href: "/portal/chamados", rotulo: "Chamados" }}
        titulo="Registrar reclamação"
      />
      <ReclamacaoForm
        unidades={unidades}
        equipamentos={equipamentos.map((e) => { const onde = partesNovas([nomeDoEquipamento(e)], [e.setor, e.localizacao]).join(" › "); return { id: e.id, unidadeId: e.unidadeId, nome: `${nomeDoEquipamento(e)}${onde ? ` (${onde})` : ""}` }; })}
        inicial={escolhido ? { unidadeId: escolhido.unidadeId, equipamentoId: escolhido.id } : undefined}
      />
    </div>
  );
}
