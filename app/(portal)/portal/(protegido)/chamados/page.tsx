import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, podeVerChamados } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { LABELS_STATUS_OS } from "@/lib/utils";
import { Plus } from "lucide-react";
import { chaveDiaBR, diaCivilPassou } from "@/lib/fuso";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { ChamadosPortal } from "@/components/portal/chamados-portal";

export const metadata: Metadata = { title: "Portal — Chamados" };
export const dynamic = "force-dynamic";

/** Os chamados e as OS do cliente (as 200 mais recentes), na tabela compartilhada; no celular, lista compacta */
export default async function PortalChamados() {
  const sessao = await requirePortalSession();
  if (!podeVerChamados(sessao)) return <SemAcesso />;
  const { user } = sessao;
  const ordens = await prisma.ordemServico.findMany({
    where: { empresaId: user.empresaId, clienteId: user.clienteId },
    select: {
      id: true, numero: true, chamadoNumero: true, descricao: true, status: true, origem: true, criadoEm: true, previsaoConclusao: true,
      unidade: { select: { nome: true } },
      equipamento: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
    },
    orderBy: { criadoEm: "desc" },
    take: 200,
  });
  const podeAbrir = !!user.permissoes?.abrirChamados;

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Chamados" descricao="Chamados abertos e visitas da equipe."
        acoes={podeAbrir ? <Link href="/portal/chamados/novo" className="btn-primary" data-abrir-chamado><Plus className="w-4 h-4" aria-hidden /> Abrir chamado</Link> : undefined}
      />
      <ChamadosPortal
        podeAbrir={podeAbrir}
        chamados={ordens.map((o) => ({
          id: o.id, numero: o.chamadoNumero ?? o.numero, descricao: o.descricao.split("\n")[0], status: o.status, statusRotulo: LABELS_STATUS_OS[o.status] ?? o.status,
          portal: o.origem === "PORTAL_CLIENTE", aberto: chaveDiaBR(o.criadoEm),
          visita: o.previsaoConclusao ? chaveDiaBR(o.previsaoConclusao) : null, visitaPassou: !!o.previsaoConclusao && diaCivilPassou(o.previsaoConclusao),
          local: o.unidade?.nome ?? null, equipamento: o.equipamento ? nomeDoEquipamento(o.equipamento) : null,
        }))}
      />
    </div>
  );
}
