import { NextRequest, NextResponse } from "next/server";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { dataBR, dataISO, hojeISO } from "@/lib/pmoc";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { acaoEnvio, bloqueioEnvio, caminhoPublicoDocumento, caminhoPublicoRelatorio, envioSchema, mensagemEnvio, mensagemRelatorioMensal, vigenciaEncerradaEm } from "@/lib/pmoc-avisos";
import { competenciaValida, rotuloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { alvoDoPlano, destinoDoCliente, destinoDoLocal, registrarHistorico, tokenDoPlano } from "@/lib/pmoc-documento-server";
import { tokenDoLocal } from "@/lib/pmoc-link-publico";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { paraDoMailto } from "@/lib/cliente/contato-marcado";
import { whatsappLink } from "@/lib/utils";

/**
 * Envia o documento do plano ao cliente e registra no histórico do plano. O que vai é o LINK público
 * do documento (não há API de WhatsApp: o padrão do sistema é o link wa.me, que abre a conversa com
 * a mensagem pronta):
 *  - WHATSAPP: link wa.me para o contato marcado em Ordens (aba Comunicação); sem ele, o principal ou o celular do cadastro;
 *  - EMAIL: pelo e-mail da empresa (Resend) aos marcados em Ordens ou ao principal; sem o Resend configurado, devolve o
 *    mailto para o programa de e-mail de quem está enviando;
 *  - LINK: só o link, para copiar.
 * Exige "PMOC › Editar" (decisão do Edione, 23/12: quem só visualiza vê e baixa) e o plano publicado e ativo.
 * PMOC C4: com `mes` ("AAAA-MM"), o que vai é o RELATÓRIO MENSAL do plano (link próprio, mensagem e e-mail próprios).
 * Com `local`, vai só o documento (ou o relatório) daquele local, para o responsável por ele no cadastro do local.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const corpo = envioSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Canal de envio inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { canal } = corpo.data;
  const mes = corpo.data.mes || null, local = corpo.data.local || null;

  const p = await prisma.pmoc.findFirst({
    where: { id, empresaId },
    select: {
      id: true, nome: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true, clienteId: true, unidadeId: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      ...(local ? { equipamentos: { where: { equipamento: { ativo: true, unidadeId: local } }, take: 1, select: { equipamentoId: true } } } : {}),
    },
  });
  if (!p) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  const bloqueio = bloqueioEnvio(p);
  if (bloqueio) return NextResponse.json({ erro: bloqueio }, { status: 409 });
  if (mes && !competenciaValida(mes, { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hojeISO()))
    return NextResponse.json({ erro: "Escolha um mês da vigência do plano, até o mês atual.", campos: { mes: "Escolha um mês da vigência do plano, até o mês atual." } }, { status: 400 });

  const doLocal = local ? await destinoDoLocal(local, p.clienteId, empresaId) : null;
  if (local && (!doLocal || !p.equipamentos?.length)) return NextResponse.json({ erro: "O plano não cobre este local. Atualize a página." }, { status: 404 });
  const destino = doLocal ?? await destinoDoCliente(p.clienteId, empresaId, await alvoDoPlano(p)), nomeLocal = doLocal?.local ?? null;
  const telefone = destino.whatsapp ?? "", email = destino.email ?? "";
  const empresaNome = await nomeDaEmpresa(empresaId);
  // PMOC B-1: o plano expirado ainda vai, mas com "Vigência encerrada" na mensagem, no e-mail e no histórico
  const encerradaEm = vigenciaEncerradaEm(p);
  const vigencia = `${dataBR(p.dataInicio)} a ${dataBR(p.dataExpiracao)}${encerradaEm ? " · vigência encerrada" : ""}`;

  // O responsável pelo local recebe um link assinado, que abre só o local dele
  const chave = await tokenDoPlano(id), token = local ? tokenDoLocal(id, local, chave) : chave;
  const publicUrl = `${new URL(req.url).origin}${mes ? caminhoPublicoRelatorio(token, mes) : caminhoPublicoDocumento(token)}`;
  const mensagem = mes
    ? mensagemRelatorioMensal({ contato: destino.contato, nomePmoc: p.nome, empresa: empresaNome, url: publicUrl, mes, encerradaEm, local: nomeLocal })
    : mensagemEnvio({ contato: destino.contato, nomePmoc: p.nome, empresa: empresaNome, url: publicUrl, vigencia: `${dataBR(p.dataInicio)} a ${dataBR(p.dataExpiracao)}`, encerradaEm, local: nomeLocal });
  const whatsappUrl = telefone ? whatsappLink(telefone, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
  const plano = [/pmoc/i.test(p.nome) ? p.nome : `PMOC ${p.nome}`, nomeLocal].filter(Boolean).join(" · ");
  const assunto = mes ? `Relatório de ${rotuloCompetencia(mes)} · ${plano}` : `${plano} · ${empresaNome}`;
  const mailtoUrl = `mailto:${paraDoMailto(destino.emails)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagem)}`;
  const historico = (detalhes: string | null) => registrarHistorico(prisma, {
    pmocId: id, usuarioId: session.user!.id, acao: acaoEnvio(canal, mes),
    detalhes: [[nomeLocal, detalhes].filter(Boolean).join(" · "), encerradaEm ? `Vigência encerrada em ${encerradaEm}.` : null].filter(Boolean).join(" ") || null,
  });

  let emailEnviado = false, erroEmail: string | null = null;
  if (canal === "WHATSAPP") {
    await historico(telefone ? [destino.contato, telefone].filter(Boolean).join(" · ") : local ? "Sem WhatsApp do responsável: o contato é escolhido na conversa." : "Sem WhatsApp no cadastro do cliente: o contato é escolhido na conversa.");
  } else if (canal === "LINK") {
    await historico(null);
  } else if (await emailConfigAtiva(empresaId)) {
    if (!email) return NextResponse.json({ erro: local ? "O local não tem responsável com e-mail. Defina o responsável ou envie por WhatsApp." : "O cliente não tem e-mail no cadastro. Cadastre o e-mail do contato principal ou envie por WhatsApp." }, { status: 422 });
    const r = await enviarEmail(empresaId, {
      tipo: mes ? "PMOC_RELATORIO_MENSAL" : "PMOC_DOCUMENTO", para: destino.emails, referenciaId: id, referenciaTipo: "Pmoc",
      variaveis: { cliente_nome: nomeExibido(p.cliente), pmoc_nome: nomeLocal ? `${p.nome} · ${nomeLocal}` : p.nome, vigencia, link_documento: publicUrl, ...(mes ? { mes_referencia: rotuloCompetencia(mes) } : {}) },
    }).catch(() => ({ ok: false, erro: "E-mail não enviado. Tente de novo." }));
    emailEnviado = r.ok;
    if (r.ok) await historico(email);
    else erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
  } else {
    // Sem o e-mail da empresa configurado: abre o programa de e-mail de quem envia, com tudo preenchido
    await historico(email ? `pelo e-mail do usuário, para ${email}` : "pelo e-mail do usuário");
  }

  return NextResponse.json({ canal, publicUrl, whatsappUrl, mailtoUrl, emailEnviado, erroEmail, para: canal === "EMAIL" ? email || null : canal === "WHATSAPP" ? telefone || null : null });
}
