import type { Metadata } from "next";
import { partesNovas } from "@/lib/publico/local";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, locaisDoPortal } from "@/lib/portal-server";
import { dentroDoLocal } from "@/lib/portal/escopo-local";
import { temModulo } from "@/lib/modulos/servidor";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { servicoDaReclamacao } from "@/lib/portal/reclamacao-server";
import { reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { ReclamacaoForm } from "@/components/portal/reclamacao-form";

export const metadata: Metadata = { title: "Portal · Registrar reclamação" };
export const dynamic = "force-dynamic";

/**
 * A34 — "Registrar reclamação" no portal (quem abre chamados). Desligada em Configurações › Ocorrências › Portal do
 * cliente: a página volta para os chamados.
 */
export default async function ReclamacaoPage({ searchParams }: { searchParams: Promise<{ equipamento?: string; chamado?: string }> }) {
  const { user } = await requirePortalSession();
  if (!user.permissoes?.abrirChamados || !(await reclamacaoNoPortal(user.empresaId))) redirect("/portal/chamados");
  const { equipamento: pedido, chamado } = await searchParams;
  const [unidades, equipamentos, servico] = await Promise.all([
    // Acessos por local (#607): o Usuário de local só escolhe os locais dele
    locaisDoPortal(user, { soAtivos: true }),
    // Loja de Módulos: Equipamentos desligado = a reclamação entra sem escolher equipamento (o servidor também ignora)
    !(await temModulo(user.empresaId, "equipamentos")) ? Promise.resolve([]) : prisma.equipamento.findMany({
      where: { empresaId: user.empresaId, ativo: true, unidade: { clienteId: user.clienteId, ativo: true, ...dentroDoLocal(user) } },
      select: { id: true, nome: true, marca: true, modelo: true, tipo: true, capacidade: true, setor: true, localizacao: true, unidadeId: true, tipoEquipamento: { select: { nome: true } } },
      orderBy: [{ nome: "asc" }, { marca: "asc" }],
    }),
    // Veio do serviço concluído: só a OS que este contato pode ver (a rota confere de novo)
    typeof chamado === "string" && chamado ? servicoDaReclamacao(user, chamado) : Promise.resolve(null),
  ]);
  const escolhido = equipamentos.find((e) => e.id === (servico ? servico.equipamentoId : pedido)) ?? null;
  const local = servico?.unidadeId && unidades.some((u) => u.id === servico.unidadeId) ? servico.unidadeId : null;
  return (
    <div className="space-y-6 max-w-3xl">
      <PortalTitulo
        voltar={servico ? { href: `/portal/chamados/${servico.id}`, rotulo: servico.numero } : escolhido ? { href: `/portal/equipamentos/${escolhido.id}`, rotulo: nomeNoPortal(escolhido) } : { href: "/portal/chamados", rotulo: "Chamados" }}
        titulo="Registrar reclamação"
      />
      <ReclamacaoForm
        unidades={unidades}
        equipamentos={equipamentos.map((e) => { const onde = partesNovas([nomeNoPortal(e)], [e.setor, e.localizacao]).join(" › "); return { id: e.id, unidadeId: e.unidadeId, nome: `${nomeNoPortal(e)}${onde ? ` (${onde})` : ""}` }; })}
        inicial={escolhido ? { unidadeId: escolhido.unidadeId, equipamentoId: escolhido.id } : local ? { unidadeId: local, equipamentoId: "" } : undefined}
        servico={servico ? { id: servico.id, rotulo: servico.rotulo } : undefined}
      />
    </div>
  );
}
