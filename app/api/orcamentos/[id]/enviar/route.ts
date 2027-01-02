import { NextRequest, NextResponse } from "next/server";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { buildPublicUrl, buildMailtoLink } from "@/lib/orcamento-helpers";
import { contatosDoAssunto } from "@/lib/cliente/contato-marcado";
import { whatsappLink } from "@/lib/utils";
import { emailConfigAtiva, enviarOrcamento, orcamentoTemEmail } from "@/lib/email";
import { numeroFormalOrcamento } from "@/lib/orcamentos/proposta";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { bloqueioEnvio, CICLO_RECOMECA } from "@/lib/orcamentos/ciclo";
import { ONDE_DESCONTO_LIVRE } from "@/lib/orcamentos/aprovacao-desconto";
import { escopoBarra } from "@/lib/escopo/proprios-server";

import { saudacao } from "@/lib/mensagens/saudacao";
/** `confirmado`: a pessoa disse que mandou pelo e-mail do aparelho (o servidor não tem como saber) */
const corpoSchema = z.object({ canal: z.enum(["EMAIL", "WHATSAPP", "LINK"]).optional(), confirmado: z.boolean().optional() }).nullable();

/**
 * Envia a proposta ao cliente e registra na linha do tempo (rastreável):
 *  - EMAIL: pelo e-mail da empresa (Resend) ao contato A/C (e os de comunicação em cópia); sem o
 *    Resend configurado (ou se ele falhar), devolve o mailto para o e-mail do usuário com `confirmarEnvio`, sem marcar
 *    nada: só a confirmação da pessoa (`confirmado`) marca Enviado;
 *  - WHATSAPP: link wa.me para o contato A/C; sem número nele, o marcado em Orçamentos (aba Comunicação), o contato
 *    principal e o cadastro do cliente;
 *  - LINK: só o link (copiar).
 * Marca ENVIADO (a 1ª data de envio fica). "Visualizado" vem quando o cliente abre o link.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const empresaNome = await nomeDaEmpresa(empresaId);
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Canal de envio inválido. Atualize a página e tente de novo." }, { status: 400 });
  const canal = corpo.data?.canal;

  const orcamento = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    include: {
      cliente: { select: { email: true, celular: true, telefone: true, nome: true } },
      contatoCliente: { select: { nome: true, email: true, whatsapp: true, telefone: true, ativo: true } },
    },
  });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  // Encerrado (aprovado/cancelado/convertido) ou validade vencida: um link que o cliente não consegue
  // mais aprovar não serve — mesma regra dos ícones da lista (lib/orcamentos/ciclo.ts)
  const bloqueio = bloqueioEnvio(orcamento);
  if (bloqueio) return NextResponse.json({ erro: bloqueio }, { status: 400 });

  // A venda aprovada continua aprovada: enviar o pedido de venda não reabre a negociação
  const venda = orcamento.status === "APROVADO";
  const origem = new URL(req.url).origin;
  const publicUrl = buildPublicUrl(orcamento.tokenPublico, origem);
  const numero = numeroFormalOrcamento(orcamento.codigo);
  const contato = orcamento.contatoCliente?.ativo === false ? null : orcamento.contatoCliente;
  const emailDest = contato?.email || orcamento.cliente.email || "";
  const mailtoUrl = emailDest ? buildMailtoLink(emailDest, empresaNome, `Nº ${numero}`, publicUrl) : null;
  let telefone = contato?.whatsapp || contato?.telefone || "", quemRecebe = contato?.nome ?? null;
  if (!telefone) {
    const { whatsapp, principal } = await contatosDoAssunto(orcamento.clienteId, "ORCAMENTOS", { unidadeId: orcamento.unidadeId });
    const reserva = whatsapp?.numero ?? principal?.whatsapp ?? principal?.telefone;
    if (reserva) { telefone = reserva; quemRecebe = (whatsapp ?? principal)!.nome; }
    else telefone = orcamento.cliente.celular || orcamento.cliente.telefone || "";
  }
  const ola = saudacao(quemRecebe);
  const msgWhats =
    `${ola}\n\nSegue o ${venda ? "pedido de venda" : "orçamento"} Nº ${numero} de ${empresaNome}:\n${publicUrl}` +
    (venda ? "" : `\n\nPelo link acima é possível aprovar, recusar ou pedir ajuste.`);
  const whatsappUrl = telefone ? whatsappLink(telefone, msgWhats) : null;
  // Sem para onde mandar, nada sai: o orçamento não passa a Enviado e a tela pede o e-mail ou o celular ali mesmo
  const configAtiva = canal === "EMAIL" && await emailConfigAtiva(empresaId);
  if (canal === "EMAIL" && !mailtoUrl && !(configAtiva && await orcamentoTemEmail(empresaId, id)))
    return NextResponse.json({ erro: "Cliente sem e-mail. Preencha o e-mail no cadastro para enviar o orçamento.", falta: "EMAIL" }, { status: 400 });
  if (canal === "WHATSAPP" && !whatsappUrl)
    return NextResponse.json({ erro: "Cliente sem celular. Preencha o celular no cadastro para enviar o orçamento.", falta: "WHATSAPP" }, { status: 400 });

  const confirmado = canal === "EMAIL" && !!corpo.data?.confirmado;
  if (confirmado && !mailtoUrl) return NextResponse.json({ erro: "Cliente sem e-mail. Preencha o e-mail no cadastro para enviar o orçamento.", falta: "EMAIL" }, { status: 400 });
  // Sem o e-mail da empresa, quem manda é a pessoa: abrir o e-mail do aparelho não é ter enviado
  if (canal === "EMAIL" && !configAtiva && !confirmado)
    return NextResponse.json({ orcamento, publicUrl, mailtoUrl, whatsappUrl, emailEnviado: false, para: emailDest, erroEmail: null, confirmarEnvio: true });

  const atualizado = await prisma.orcamento.update({
    // O desconto pode ter voltado a aguardar entre a leitura e aqui
    where: { id, ...(!venda && ONDE_DESCONTO_LIVRE) },
    data: {
      ...(!venda && { status: "ENVIADO" }),
      // O recusado que sai de novo é um ciclo novo; o reenvio do que ainda espera resposta guarda a 1ª data
      ...(orcamento.status === "REPROVADO" ? { ...CICLO_RECOMECA, enviadoEm: new Date() } : { enviadoEm: orcamento.enviadoEm ?? new Date() }),
    },
  }).catch((e) => { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return null; throw e; });
  if (!atualizado) return NextResponse.json({ erro: "O orçamento mudou agora há pouco. Atualize a página." }, { status: 409 });

  const evento = (tipo: string, detalhe: string | null) =>
    registrarEvento({ empresaId, orcamentoId: id, tipo, detalhe, usuarioId: session.user!.id });

  let emailEnviado = false;
  let para: string | null = null;
  let erroEmail: string | null = null;

  if (canal === "EMAIL") {
    if (confirmado) {
      await evento("ENVIADO", `pelo e-mail do usuário, para ${emailDest}`);
    } else {
      const r = await enviarOrcamento(id).catch(() => ({ ok: false, erro: "E-mail não enviado. Tente de novo." } as { ok: boolean; erro?: string; para?: string; cc?: string[] }));
      emailEnviado = r.ok;
      para = r.para ?? null;
      if (r.ok) await evento("ENVIADO_EMAIL", [r.para, r.cc?.length ? `cópia: ${r.cc.join(", ")}` : null].filter(Boolean).join(" · "));
      else {
        erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
        // Não saiu: volta a situação de antes (se ninguém mexeu no orçamento enquanto o e-mail era tentado)
        await prisma.orcamento.updateMany({
          where: { id, empresaId, status: atualizado.status, atualizadoEm: atualizado.atualizadoEm },
          data: {
            status: orcamento.status, enviadoEm: orcamento.enviadoEm, visualizadoEm: orcamento.visualizadoEm, visualizacoes: orcamento.visualizacoes,
            respostaVistaEm: orcamento.respostaVistaEm, totalLembretes: orcamento.totalLembretes, lembreteEnviadoEm: orcamento.lembreteEnviadoEm,
          },
        });
        return NextResponse.json({ orcamento, publicUrl, mailtoUrl, whatsappUrl, emailEnviado, para: emailDest || null, erroEmail, confirmarEnvio: !!mailtoUrl });
      }
    }
  } else if (canal === "WHATSAPP") {
    if (whatsappUrl) await evento("ENVIADO_WHATSAPP", quemRecebe ? `${quemRecebe} · ${telefone}` : telefone);
  } else if (canal === "LINK") {
    await evento("LINK_COPIADO", null);
  } else {
    // Sem canal (chamadas antigas): envio automático por e-mail, se a empresa ligou essa opção
    const cfgEmail = await prisma.emailConfig.findUnique({ where: { empresaId } });
    if (cfgEmail?.ativo && cfgEmail.notifOrcamentoEnviado) {
      const r = await enviarOrcamento(id).catch(() => ({ ok: false } as { ok: boolean; para?: string }));
      emailEnviado = r.ok;
      if (r.ok) await evento("ENVIADO_EMAIL", r.para ?? null);
    }
  }

  return NextResponse.json({ orcamento: atualizado, publicUrl, mailtoUrl, whatsappUrl, emailEnviado, para, erroEmail });
}
