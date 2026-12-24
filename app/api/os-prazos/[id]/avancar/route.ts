import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { NextRequest, NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { exigirPermissao } from "@/lib/permissoes-server";
import { LABELS_RESPONSAVEL_PRAZO, aplicarVariaveis, whatsappLink } from "@/lib/utils";
import { linkDaOsNoServidor, urlDoLink } from "@/lib/os/compartilhar-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { enviarEmail } from "@/lib/email";

/**
 * Avançar a etapa avisa o responsável da próxima, pelo canal dela: WhatsApp abre a conversa com a mensagem pronta;
 * E-mail sai na hora; "Sem aviso" (SISTEMA) não manda nada. Sem contato, ou com o envio recusado, a etapa avança e a
 * resposta traz `aviso`, com o motivo: a tela mostra.
 */
type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const usuarioNome = session.user!.name ?? "Sistema";

  const prazo = await prisma.osPrazo.findFirst({
    where: { id, ordemServico: comEscopo({ empresaId }, filtroOrdens(session.user)) }, // COM-1: escopo
    include: {
      etapas: { orderBy: { ordem: "asc" } },
      ordemServico: {
        select: {
          id: true, numero: true,
          cliente: { select: { nome: true, nomeFantasia: true, celular: true, email: true } },
          responsavel: { select: { nome: true, telefone: true, email: true } },
        },
      },
    },
  });
  if (!prazo) return NextResponse.json({ erro: "Prazo não encontrado. Atualize a página." }, { status: 404 });
  if (prazo.status !== "ATIVO" && prazo.status !== "ATRASADO") {
    return NextResponse.json({ erro: "Este prazo não está ativo. Atualize a página." }, { status: 400 });
  }

  const atual = prazo.etapas.find((e) => e.ordem === prazo.etapaAtual);
  if (!atual) return NextResponse.json({ erro: "Etapa atual não encontrada. Atualize a página." }, { status: 400 });

  // Conclui a etapa atual
  await prisma.osPrazoEtapa.update({
    where: { id: atual.id },
    data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPor: usuarioNome },
  });

  const proxima = prazo.etapas.find((e) => e.ordem === prazo.etapaAtual + 1);

  let whatsappUrl: string | null = null;
  let aviso: string | null = null;

  if (proxima) {
    await prisma.osPrazoEtapa.update({ where: { id: proxima.id }, data: { status: "EM_ANDAMENTO" } });
    await prisma.osPrazo.update({ where: { id }, data: { etapaAtual: prazo.etapaAtual + 1, status: "ATIVO" } });

    // Notifica responsável da próxima etapa
    if (proxima.canal !== "SISTEMA") {
      const porEmail = proxima.canal === "EMAIL";
      const origin = req.nextUrl.origin;
      const cliente = prazo.ordemServico.cliente;
      // O cliente não entra em /ordens: para ele vai o relatório ou o chamado do portal; sem nenhum dos dois, sem link
      const doCliente = proxima.responsavel === "CLIENTE" ? await linkDaOsNoServidor(empresaId, prazo.ordemServico.id) : null;
      const link = !doCliente ? `${origin}/ordens/${prazo.ordemServico.id}` : doCliente.tipo === "nenhum" ? "" : urlDoLink(origin, doCliente);
      const vars: Record<string, string> = {
        os_numero: prazo.ordemServico.numero,
        cliente_nome: nomeExibido(cliente),
        prazo_etapa: proxima.nome,
        link,
      };
      const texto = proxima.mensagem
        ? aplicarVariaveis(proxima.mensagem, vars)
        : `Nova etapa "${proxima.nome}" iniciada na ${rotuloDaOs(prazo.ordemServico.numero)}.${link ? ` ${link}` : ""}`;

      const campo = porEmail ? "email" as const : "telefone" as const;
      const pessoa =
        proxima.responsavel === "CLIENTE" ? { nome: nomeExibido(cliente), telefone: cliente.celular, email: cliente.email } :
        proxima.responsavel === "TECNICO" ? prazo.ordemServico.responsavel :
        await prisma.usuario.findFirst({
          where: { empresaId, ativo: true, role: { in: ["GERENTE", "ADMIN"] }, ...(porEmail ? {} : { telefone: { not: null } }) },
          orderBy: { criadoEm: "asc" }, select: { nome: true, telefone: true, email: true },
        });
      const contato = pessoa?.[campo] ?? null;

      const quem = LABELS_RESPONSAVEL_PRAZO[proxima.responsavel];
      if (!contato?.trim()) aviso = `Etapa avançada sem aviso: ${quem} sem ${porEmail ? "e-mail" : "telefone"} no cadastro.`;
      else if (porEmail) {
        const r = await enviarEmail(empresaId, {
          tipo: "OS_COMENTARIO", para: contato,
          referenciaId: prazo.ordemServico.id, referenciaTipo: "OS",
          variaveis: { cliente_nome: pessoa!.nome, numero_os: prazo.ordemServico.numero, autor_comentario: usuarioNome, mensagem_comentario: texto, anexos_comentario: "", link_portal: "" },
        }).catch(() => ({ ok: false, erro: "E-mail não enviado. Tente de novo." }));
        if (!r.ok) aviso = `Etapa avançada sem aviso: ${r.erro ?? "e-mail não enviado."}`;
      } else whatsappUrl = whatsappLink(contato, texto);
      if (!aviso) await prisma.osPrazoEtapa.update({ where: { id: proxima.id }, data: { notificacaoEnviada: true } });
    }
  } else {
    // Era a última etapa → conclui o prazo
    await prisma.osPrazo.update({ where: { id }, data: { status: "CONCLUIDO" } });
  }

  return NextResponse.json({ ok: true, concluido: !proxima, whatsappUrl, aviso });
}
