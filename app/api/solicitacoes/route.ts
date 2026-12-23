import { NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { prisma } from "@/lib/prisma";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { SOLICITACAO_PENDENTE, separarDescricao } from "@/lib/solicitacoes";
import { textoUrgenciaCliente } from "@/lib/portal/chamado-urgencia";
import { formatarTelefone } from "@/lib/whatsapp/telefone";

/** Solicitações pendentes dos clientes (chamados do portal, do QR Code e do WhatsApp ainda não aceitos nem recusados). */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "excluir"]]);
  if (guard.erro) return guard.resposta;
  const barrado = bloqueioPainelTecnico(guard.session); // a caixa é do escritório: o app do técnico não a usa
  if (barrado) return barrado;
  const empresaId = guard.session.user!.empresaId;

  const lista = await prisma.ordemServico.findMany({
    where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE }, filtroOrdens(guard.session.user)), // COM-1: escopo
    select: {
      id: true, numero: true, chamadoNumero: true, prioridade: true, descricao: true, criadoEm: true,
      urgenciaCliente: true, motivoUrgenciaCliente: true, origem: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true } },
      equipamento: { select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
      contatoOrigem: { select: { nome: true, email: true, telefone: true, whatsapp: true } },
      _count: { select: { anexos: true } },
      // Atendimento WhatsApp (PR 4): a conversa de onde a Solicitação nasceu ("Abrir conversa" no cartão)
      whatsappVinculos: { where: { como: "ABRIU" }, take: 1, select: { conversa: { select: { id: true, telefone: true, nomePerfil: true } } } },
    },
    orderBy: { criadoEm: "asc" },
  });

  return NextResponse.json(lista.map((s) => {
    const { texto, contatoQr, viaQr } = separarDescricao(s.descricao);
    const c = s.contatoOrigem;
    const wa = s.origem === "WHATSAPP" ? s.whatsappVinculos[0]?.conversa ?? null : null;
    // Do WhatsApp sem contato do cadastro: quem escreveu (nome do perfil e o número)
    const contatoWa = wa ? [wa.nomePerfil, formatarTelefone(wa.telefone)].filter(Boolean).join(" · ") : null;
    return {
      id: s.id,
      numero: s.chamadoNumero ?? s.numero,
      canal: s.origem === "WHATSAPP" ? "WhatsApp" : viaQr ? "QR Code" : "Portal do cliente",
      conversaId: wa?.id ?? null,
      prioridade: s.prioridade,
      // Rodada 2 (C): a urgência que o CLIENTE informou, com o motivo ("Urgente — Equipamento parado"); null nos antigos
      urgenciaCliente: textoUrgenciaCliente(s.urgenciaCliente, s.motivoUrgenciaCliente),
      descricao: texto,
      criadoEm: s.criadoEm,
      cliente: nomeExibido(s.cliente),
      endereco: s.unidade
        ? [s.unidade.nome, [s.unidade.logradouro, s.unidade.numero].filter(Boolean).join(", "), s.unidade.bairro, s.unidade.cidade].filter(Boolean).join(" — ")
        : null,
      equipamento: s.equipamento ? nomeDoEquipamento(s.equipamento) : null,
      contato: c ? [c.nome, c.telefone ?? c.whatsapp, c.email].filter(Boolean).join(" · ") : contatoQr ?? contatoWa,
      fotos: s._count.anexos,
    };
  }));
}
