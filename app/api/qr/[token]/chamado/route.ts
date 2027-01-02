import { NextRequest, NextResponse } from "next/server";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { lerJsonLimitado } from "@/lib/publico/corpo-limitado";
import type { OrdemServico } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { qrUtilizavel } from "@/lib/qrcode-server";
import { proximoNumeroOs } from "@/lib/os-server";
import { mesclarQrConfig } from "@/lib/qr-config";
import { getPortalSession } from "@/lib/auth-portal";
import { contatoVeLocal } from "@/lib/portal/escopo-local";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { validarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { TIPOS_IMAGEM, MAX_FOTOS_CHAMADO } from "@/lib/anexos";
import { z } from "zod";
import { proximoNumero } from "@/lib/numeracao-server";
import { criarComArquivo, prepararAnexos } from "@/lib/arquivos/servidor";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { ChamadoRepetido, chamadoReenviado, travarReenvio } from "@/lib/portal/reenvio-server";
import { agendarPush, notificarSolicitacaoPortal } from "@/lib/push/eventos";
import { ACAO_CHAMADO_QR, ACAO_ORCAMENTO_QR, contatoDigitadoNoQr } from "@/lib/os/quem-abriu";

type Params = { params: Promise<{ token: string }> };

/** SEG-14: teto do corpo do chamado pelo QR (6 fotos reduzidas no navegador cabem com folga). */
const MAX_CORPO_CHAMADO_QR = 6 * 1024 * 1024;

const chamadoSchema = z.object({
  tipo: z.enum(["CHAMADO", "ORCAMENTO"]).default("CHAMADO"),
  nome: z.string().min(2, "Informe seu nome").max(120),
  email: z.string().email("E-mail inválido: confira o endereço.").max(160).optional().or(z.literal("")),
  telefone: z.string().max(20).optional().or(z.literal("")),
  descricao: z.string().min(5, "Descreva o problema (mín. 5 caracteres)").max(2000),
  // Fotos no mesmo formato do chamado do portal (C2): data URL já reduzida no navegador
  fotos: z.array(z.object({
    nome: z.string(),
    tipo: z.string(),
    tamanho: z.number(),
    conteudo: z.string(),
  })).max(MAX_FOTOS_CHAMADO, `Envie no máximo ${MAX_FOTOS_CHAMADO} fotos`).default([]),
});

export async function POST(req: NextRequest, { params }: Params) {
  const { token } = await params;

  // Rota pública: limite por IP para não encherem a fila de OS
  const alvos = { ip: ipDaRequisicao(req.headers) };
  const bloqueio = await conferirBloqueio("CHAMADO_PUBLICO", alvos);
  if (bloqueio.bloqueado) {
    return NextResponse.json({ erro: `Muitas solicitações. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429 });
  }
  await registrarTentativa("CHAMADO_PUBLICO", alvos);

  const qrcode = await prisma.qrcode.findUnique({
    where: { tokenPublico: token },
    include: { equipamento: { select: { id: true, empresaId: true, unidadeId: true, ativo: true, nome: true, marca: true, modelo: true, patrimonio: true, numeroSerie: true, unidade: { select: { clienteId: true } } } } },
  });
  // Inativo ou CANCELADO (etiqueta perdida/danificada) não abre chamado
  if (!qrcode || !qrcode.equipamento || !qrUtilizavel(qrcode)) {
    return NextResponse.json({ erro: "QR Code sem equipamento. Fale com a empresa." }, { status: 404 });
  }
  const equip = qrcode.equipamento;
  const empresaId = equip.empresaId;
  // Equipamento inativo (trocado, retirado): o chamado é do LOCAL, e a descrição diz qual etiqueta foi lida
  const equipamentoId = equip.ativo ? equip.id : null;
  const lido = equip.ativo ? "" : `\nEquipamento lido: ${[rotuloDoEquipamento(equip), equip.numeroSerie?.trim() && `S/N ${equip.numeroSerie.trim()}`].filter(Boolean).join(" · ")} (cadastro inativo)`;

  // Respeita as configurações de acesso público
  const cfg = mesclarQrConfig(
    (await prisma.configuracao.findUnique({ where: { empresaId }, select: { qrConfig: true } }))?.qrConfig,
  );
  if (!cfg.paginaPublicaAtiva) return NextResponse.json({ erro: "Página pública desativada." }, { status: 403 });

  // SEG-14: corpo com teto (as fotos vêm reduzidas no navegador; 6 delas cabem com folga)
  const corpo = await lerJsonLimitado(req, MAX_CORPO_CHAMADO_QR);
  if (!corpo.ok && corpo.grande) {
    return NextResponse.json({ erro: "As fotos passam do tamanho permitido. Envie menos fotos ou fotos menores." }, { status: 413 });
  }
  // QA-19: rota pública responde só a frase (sem o detalhe do zod)
  const parsed = chamadoSchema.safeParse(corpo.ok ? corpo.json : null);
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Confira os dados do chamado.");
  const d = parsed.data;

  // "Somente logado": vale o contato do portal DA MESMA EMPRESA e DO MESMO CLIENTE do equipamento
  // Acessos por local (#607, item j): o Usuário de outro local lendo o QR abre como sem login (nome e contato
  // digitados) e não acompanha o chamado pelo portal; o Usuário DAQUELE local vê o chamado pelo local
  const sessao = await getPortalSession();
  const logado = !!sessao?.user
    && sessao.user.empresaId === empresaId
    && sessao.user.clienteId === equip.unidade!.clienteId
    && contatoVeLocal(sessao.user, equip.unidadeId);
  // SEG-13: só o login do portal liga o chamado a um contato. Sem login, o e-mail digitado não prova quem é:
  // o chamado fica com o nome e o contato digitados (solicitanteNome/solicitanteContato), sem entrar no portal
  // do contato nem mandar os avisos da execução para ele
  const contatoId = logado ? sessao!.user.id : null;

  // Gating por tipo, conforme configurações
  if (d.tipo === "ORCAMENTO") {
    if (!cfg.botaoOrcamento || (cfg.orcamentoSomenteLogado && !logado)) {
      return NextResponse.json({ erro: "A empresa não recebe pedido de orçamento por aqui. Fale com a empresa." }, { status: 403 });
    }
  } else if (!cfg.botaoChamado || (cfg.chamadoSomenteLogado && !logado)) {
    return NextResponse.json({ erro: "A empresa não recebe chamado por aqui. Fale com a empresa." }, { status: 403 });
  }

  // SEG-14: sem login, no máximo CHAMADO_QR_ETIQUETA chamados por etiqueta em 24 horas (só o chamado criado conta)
  const etiqueta = { usuarioId: `qr:${qrcode.id}` };
  if (!logado) {
    const cheia = await conferirBloqueio("CHAMADO_QR_ETIQUETA", etiqueta);
    if (cheia.bloqueado) {
      return NextResponse.json({ erro: "Este equipamento já recebeu muitos chamados hoje. Fale com a empresa pelo telefone ou WhatsApp." }, { status: 429 });
    }
  }

  // QA-25: anônimo informa ao menos um contato (a confirmação diz que a equipe responde "pelos dados informados");
  // o contato logado no portal já é conhecido
  if (!logado && !d.email?.trim() && !d.telefone?.trim()) {
    return NextResponse.json({ erro: "Informe um e-mail ou um telefone para a equipe responder." }, { status: 400 });
  }

  // Fotos (C2): só imagens, conferidas pelo CONTEÚDO — igual ao chamado do portal logado
  const fotos: ArquivoValidado[] = [];
  for (const f of d.fotos) {
    const v = validarDataUrl(f.conteudo, f.nome, {
      tipos: TIPOS_IMAGEM,
      mensagemTipo: "Envie apenas fotos (JPG, PNG ou WEBP).",
    });
    if (!v.ok) return NextResponse.json({ erro: `Foto "${f.nome}": ${v.erro}` }, { status: 400 });
    fotos.push(v.arquivo);
  }

  const gestor =
    (await prisma.usuario.findFirst({ where: { empresaId, ativo: true, role: { in: ["ADMIN", "GERENTE"] } }, select: { id: true }, orderBy: { criadoEm: "asc" } })) ??
    (await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, select: { id: true } }));
  if (!gestor) return NextResponse.json({ erro: "Empresa sem usuário responsável." }, { status: 400 });


  const contato = [`Solicitante: ${d.nome}`, d.email ? `E-mail: ${d.email}` : null, d.telefone ? `Telefone: ${d.telefone}` : null]
    .filter(Boolean)
    .join(" · ");
  const marcador = d.tipo === "ORCAMENTO" ? "[Orçamento via QR Code]" : "[Chamado via QR Code]";
  const descricao = `${d.tipo === "ORCAMENTO" ? "Solicitação de orçamento. " : ""}${d.descricao}${lido}\n\n${marcador} ${contato}`;

  // Internet ruim: a solicitação já entrou e só a resposta se perdeu. O segundo toque devolve o mesmo protocolo
  const igual = { empresaId, unidadeId: equip.unidadeId, equipamentoId, canalAbertura: "QR_CODE", solicitanteNome: d.nome.trim(), contatoOrigemId: contatoId, descricao };
  const jaAberto = await chamadoReenviado(prisma, igual, fotos);
  if (jaAberto) return NextResponse.json({ chamadoNumero: jaAberto.chamadoNumero, repetido: true });

  // OS e chamado numerados pelo contador da empresa (sob trava, na mesma transação do INSERT):
  // nunca "total + 1", que repetia número depois de uma exclusão
  // As fotos vão ao armazenamento de arquivos (quando ligado) antes da OS; se a criação falhar, o que foi enviado é apagado
  const anexos = await prepararAnexos(empresaId, fotos);
  let os: OrdemServico;
  try {
  os = await criarComArquivo(anexos.guardados, () => prisma.$transaction(async (tx) => {
  await travarReenvio(tx, `qr:${qrcode.id}`);
  const gravadoAgora = await chamadoReenviado(tx, igual, fotos);
  if (gravadoAgora) throw new ChamadoRepetido(gravadoAgora);
  const numero = await proximoNumeroOs(tx, empresaId);
  const chamadoNumero = await proximoNumero(tx, empresaId, "chamado");
  return tx.ordemServico.create({
    data: {
      empresaId,
      numero,
      chamadoNumero,
      clienteId: equip.unidade!.clienteId,
      unidadeId: equip.unidadeId,
      equipamentoId,
      contatoOrigemId: contatoId,
      criadoPorId: gestor.id,
      status: "AGUARDANDO_ATENDIMENTO",
      origem: "PORTAL_CLIENTE",
      // QA-24/QA-31: quem pediu e por onde (o gestor acima é só o dono técnico do registro)
      canalAbertura: "QR_CODE",
      solicitanteNome: d.nome.trim(),
      // #607, item h: o telefone e o e-mail digitados sem login, num campo próprio (a descrição continua com eles)
      solicitanteContato: contatoDigitadoNoQr(d, logado),
      // Chamado de atendimento: é daqui que o prazo do contrato conta. Pedido de orçamento não é
      // chamado de atendimento — não tem prazo de comparecer nem de resolver.
      chamadoAbertoEm: d.tipo === "ORCAMENTO" ? null : new Date(),
      prioridade: "NORMAL",
      descricao,
      anexos: fotos.length > 0 ? { create: anexos.linhas } : undefined,
    },
  });
  }));
  } catch (e) {
    if (e instanceof ChamadoRepetido) return NextResponse.json({ chamadoNumero: e.chamado.chamadoNumero, repetido: true });
    throw e;
  }

  // O escritório recebe o push, como no chamado do portal (depois da resposta)
  agendarPush(() => notificarSolicitacaoPortal(empresaId, os.id));
  if (!logado) await registrarTentativa("CHAMADO_QR_ETIQUETA", etiqueta);

  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: gestor.id, acao: d.tipo === "ORCAMENTO" ? ACAO_ORCAMENTO_QR : ACAO_CHAMADO_QR, detalhes: `${os.chamadoNumero} — ${d.nome}` },
  });

  // PMOC: o chamado (não o pedido de orçamento) de equipamento coberto por plano vigente vira ocorrência do plano
  if (d.tipo !== "ORCAMENTO") await semDerrubar("chamado do QR", () => sincronizarOcorrenciasDaOs(os.id, empresaId, gestor.id));
  return NextResponse.json({ chamadoNumero: os.chamadoNumero }, { status: 201 });
}
