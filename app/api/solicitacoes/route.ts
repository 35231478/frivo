import { NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { SOLICITACAO_PENDENTE, separarDescricao } from "@/lib/solicitacoes";
import { textoUrgenciaCliente } from "@/lib/portal/chamado-urgencia";

/** Solicitações pendentes dos clientes (chamados do portal/QR ainda não aceitos nem recusados). */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "excluir"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;

  const lista = await prisma.ordemServico.findMany({
    where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE }, filtroOrdens(guard.session.user)), // COM-1: escopo
    select: {
      id: true, numero: true, chamadoNumero: true, prioridade: true, descricao: true, criadoEm: true,
      urgenciaCliente: true, motivoUrgenciaCliente: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true } },
      equipamento: { select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
      contatoOrigem: { select: { nome: true, email: true, telefone: true, whatsapp: true } },
      _count: { select: { anexos: true } },
    },
    orderBy: { criadoEm: "asc" },
  });

  return NextResponse.json(lista.map((s) => {
    const { texto, contatoQr, viaQr } = separarDescricao(s.descricao);
    const c = s.contatoOrigem;
    return {
      id: s.id,
      numero: s.chamadoNumero ?? s.numero,
      canal: viaQr ? "QR Code" : "Portal do cliente",
      prioridade: s.prioridade,
      // Rodada 2 (C): a urgência que o CLIENTE informou, com o motivo ("Urgente — Equipamento parado"); null nos antigos
      urgenciaCliente: textoUrgenciaCliente(s.urgenciaCliente, s.motivoUrgenciaCliente),
      descricao: texto,
      criadoEm: s.criadoEm,
      cliente: s.cliente.nomeFantasia ?? s.cliente.nome,
      endereco: s.unidade
        ? [s.unidade.nome, [s.unidade.logradouro, s.unidade.numero].filter(Boolean).join(", "), s.unidade.bairro, s.unidade.cidade].filter(Boolean).join(" — ")
        : null,
      equipamento: s.equipamento ? nomeDoEquipamento(s.equipamento) : null,
      contato: c ? [c.nome, c.telefone ?? c.whatsapp, c.email].filter(Boolean).join(" · ") : contatoQr,
      fotos: s._count.anexos,
    };
  }));
}
