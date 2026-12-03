import { Resend } from "resend";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { TipoContato, TipoComunicacao, CanalComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { emailContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { TEMPLATES_PADRAO, substituirVariaveis, montarEmailHtml, type DadosEmpresaEmail } from "@/lib/email-templates";
import { formatarMoeda, formatarData, nomeMes } from "@/lib/utils";
import { diasAteDiaCivil } from "@/lib/fuso";

export interface ResultadoEmail { ok: boolean; erro?: string; para?: string; cc?: string[] }

function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || "").replace(/\/$/, "");
}

async function carregarConfig(empresaId: string) {
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId } });
  if (!cfg) return null;
  const apiKey = descriptografar(cfg.apiKey);
  return { ...cfg, apiKeyDecrypted: apiKey, completo: !!(cfg.ativo && apiKey && cfg.remetente) };
}

export async function emailConfigAtiva(empresaId: string): Promise<boolean> {
  const c = await carregarConfig(empresaId);
  return !!c?.completo;
}

/** Envia um e-mail usando um template (tipo) e registra no email_log. */
export async function enviarEmail(empresaId: string, p: {
  tipo: string;
  /** Um endereço ou vários no "Para" (o pacote de documentação vai para mais de um contato). */
  para: string | string[];
  cc?: string[];
  variaveis: Record<string, string>;
  referenciaId?: string;
  referenciaTipo?: string;
  /**
   * "Responder para" quando a configuração de e-mail da empresa não tem um. Nunca passa por cima
   * do que a empresa configurou — só evita que a resposta do cliente caia no remetente do sistema.
   */
  responderPara?: string | null;
  /** Anotações 01/12 (D3): arquivos anexos (ex.: o contrato vigente no e-mail da renovação da ART) */
  anexos?: { nome: string; conteudo: Uint8Array }[];
}): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "E-mail não configurado ou inativo." };
  const destinos = (Array.isArray(p.para) ? p.para : [p.para]).map((e) => (e ?? "").trim()).filter(Boolean);
  if (!destinos.length) return { ok: false, erro: "Destinatário sem e-mail." };

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { nome: true, nomeFantasia: true, telefone: true, celular: true, email: true, site: true, logo: true, endereco: true, cidade: true, estado: true },
  });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };

  const def = TEMPLATES_PADRAO.find((t) => t.tipo === p.tipo);
  const tpl = await prisma.emailTemplate.findUnique({ where: { empresaId_tipo: { empresaId, tipo: p.tipo } } });
  if (tpl && !tpl.ativo) return { ok: false, erro: "Template inativo." };

  const assuntoBase = tpl?.assunto ?? def?.assunto ?? "{{empresa_nome}}";
  const corpoBase = tpl?.corpo ?? def?.corpo ?? "";

  const vars: Record<string, string> = {
    empresa_nome: empresa.nomeFantasia ?? empresa.nome,
    empresa_telefone: empresa.telefone ?? empresa.celular ?? "",
    empresa_email: empresa.email ?? "",
    empresa_site: empresa.site ?? "",
    ...p.variaveis,
  };

  const assunto = substituirVariaveis(assuntoBase, vars);
  const corpoHtml = substituirVariaveis(corpoBase, vars);
  const botaoUrl = def?.botaoVar ? vars[def.botaoVar] : undefined;
  const dadosEmpresa: DadosEmpresaEmail = { nome: empresa.nomeFantasia ?? empresa.nome, telefone: empresa.telefone ?? empresa.celular, email: empresa.email, site: empresa.site, endereco: empresa.endereco, cidade: empresa.cidade, estado: empresa.estado, logo: empresa.logo };
  const html = montarEmailHtml({ empresa: dadosEmpresa, corpoHtml, botaoLabel: botaoUrl ? def?.botaoLabel : undefined, botaoUrl: botaoUrl || undefined });

  let ok = true, erro: string | undefined;
  try {
    const resend = new Resend(cfg.apiKeyDecrypted!);
    const from = cfg.nomeRemetente ? `${cfg.nomeRemetente} <${cfg.remetente}>` : cfg.remetente!;
    const replyTo = cfg.replyTo ?? (p.responderPara?.trim() || undefined);
    const attachments = p.anexos?.length ? p.anexos.map((a) => ({ filename: a.nome, content: Buffer.from(a.conteudo) })) : undefined;
    const res = await resend.emails.send({ from, to: destinos.length === 1 ? destinos[0] : destinos, cc: p.cc?.length ? p.cc : undefined, replyTo, subject: assunto, html, attachments } as any);
    if ((res as any)?.error) { ok = false; erro = (res as any).error.message ?? "Erro no envio."; }
  } catch (e: any) { ok = false; erro = e?.message ?? "Erro no envio."; }

  await prisma.emailLog.create({
    data: { empresaId, para: destinos.join(", "), assunto, templateId: tpl?.id ?? null, referenciaId: p.referenciaId ?? null, referenciaTipo: p.referenciaTipo ?? null, status: ok ? "ENVIADO" : "ERRO", erro: erro ?? null },
  });

  return { ok, erro };
}

/**
 * Envia um e-mail interno simples (sem template), reutilizando a configuração
 * do Resend da empresa. Usado para notificações internas — ex.: leads do site.
 */
export async function enviarEmailInterno(
  empresaId: string,
  para: string,
  assunto: string,
  html: string,
): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "E-mail não configurado ou inativo." };
  try {
    const resend = new Resend(cfg.apiKeyDecrypted!);
    const from = cfg.nomeRemetente ? `${cfg.nomeRemetente} <${cfg.remetente}>` : cfg.remetente!;
    const res = await resend.emails.send({ from, to: para, replyTo: cfg.replyTo ?? undefined, subject: assunto, html } as any);
    if ((res as any)?.error) return { ok: false, erro: (res as any).error.message ?? "Erro no envio." };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, erro: e?.message ?? "Erro no envio." };
  }
}

/** Envia um e-mail de teste para um destinatário. */
export async function enviarEmailTeste(empresaId: string, para: string): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "Preencha API Key e remetente e ative os e-mails." };
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, email: true, site: true, logo: true, endereco: true, cidade: true, estado: true } });
  const dados: DadosEmpresaEmail = { nome: empresa?.nomeFantasia ?? empresa?.nome ?? "Frivo", telefone: empresa?.telefone, email: empresa?.email, site: empresa?.site, endereco: empresa?.endereco, cidade: empresa?.cidade, estado: empresa?.estado, logo: empresa?.logo };
  const html = montarEmailHtml({ empresa: dados, corpoHtml: "<p>Este é um <strong>e-mail de teste</strong> do Frivo. Se você recebeu esta mensagem, sua configuração do Resend está funcionando! ✅</p>" });
  try {
    const resend = new Resend(cfg.apiKeyDecrypted!);
    const from = cfg.nomeRemetente ? `${cfg.nomeRemetente} <${cfg.remetente}>` : cfg.remetente!;
    const res = await resend.emails.send({ from, to: para, replyTo: cfg.replyTo ?? undefined, subject: "Teste de configuração — Frivo", html } as any);
    if ((res as any)?.error) return { ok: false, erro: (res as any).error.message };
    return { ok: true };
  } catch (e: any) { return { ok: false, erro: e?.message ?? "Erro no envio." }; }
}

function ccDoCliente(cli: { emailsCopia?: string[] | null }): string[] {
  return (cli.emailsCopia ?? []).filter(Boolean);
}

/**
 * Retorna os e-mails dos contatos de um tipo (Operacional/Financeiro/Contratual),
 * ordenados com o contato principal primeiro. Se não houver contato do tipo,
 * usa o e-mail principal do cliente como fallback. Pode retornar [] se não houver
 * nenhum e-mail disponível.
 */
export async function getContatosPorTipo(clienteId: string, tipo: TipoContato): Promise<string[]> {
  const contatos = await prisma.contatoCliente.findMany({
    where: { clienteId, tipo, ativo: true, NOT: { email: null } },
    orderBy: [{ principal: "desc" }, { nome: "asc" }],
    select: { email: true },
  });
  const emails = [...new Set(contatos.map((c) => (c.email ?? "").trim()).filter((e) => e !== ""))];
  if (emails.length > 0) return emails;

  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { email: true } });
  const principal = (cliente?.email ?? "").trim();
  return principal ? [principal] : [];
}

// Mapeia o tipo de comunicação (aba Comunicação) ao TipoContato legado, usado
// como fallback quando o cliente ainda não configurou preferências.
const LEGADO_POR_COMUNICACAO: Record<TipoComunicacao, TipoContato> = {
  ORDENS: TipoContato.OPERACIONAL,
  ORCAMENTOS: TipoContato.CONTRATUAL,
  FINANCEIRO: TipoContato.FINANCEIRO,
};

/**
 * Retorna os contatos configurados (na aba Comunicação) para receber um tipo de
 * comunicação, com o canal escolhido. Retorna [] se o cliente não configurou
 * nenhum contato para o tipo (nesse caso os envios caem no roteamento legado).
 * Base para o envio por WhatsApp — hoje só o e-mail é efetivado.
 */
export async function getContatosComunicacao(
  clienteId: string,
  tipo: TipoComunicacao,
): Promise<{ nome: string; email: string | null; whatsapp: string | null; canal: CanalComunicacao }[]> {
  const prefs = await prisma.comunicacaoPreferencia.findMany({
    where: { clienteId, tipo, contato: { ativo: true } },
    include: { contato: { select: { nome: true, email: true, whatsapp: true, principal: true } } },
    orderBy: { contato: { principal: "desc" } },
  });
  return prefs.map((p) => ({ nome: p.contato.nome, email: p.contato.email, whatsapp: p.contato.whatsapp, canal: p.canal }));
}

/**
 * E-mails que devem receber um tipo de comunicação (canais EMAIL ou AMBOS).
 * Se houver configuração explícita na aba Comunicação, ela é respeitada; caso
 * contrário, cai no roteamento legado por TipoContato (com fallback para o
 * e-mail principal do cliente).
 */
export async function getEmailsComunicacao(clienteId: string, tipo: TipoComunicacao): Promise<string[]> {
  const contatos = await getContatosComunicacao(clienteId, tipo);
  if (contatos.length > 0) {
    return [...new Set(
      contatos
        .filter((c) => c.canal === CanalComunicacao.EMAIL || c.canal === CanalComunicacao.AMBOS)
        .map((c) => (c.email ?? "").trim())
        .filter((e) => e !== ""),
    )];
  }
  return getContatosPorTipo(clienteId, LEGADO_POR_COMUNICACAO[tipo]);
}

/**
 * E-mails que recebem a cobrança/fatura (boleto, lembrete de vencimento,
 * confirmação de pagamento), em ordem de prioridade:
 *  1) e-mails de cobrança dedicados da seção "Cobrança e faturamento" (emailsFaturamento);
 *  2) roteamento FINANCEIRO (aba Comunicação → contato financeiro → e-mail do cadastro);
 *  3) e-mail do contato principal — garante que a cobrança nunca fique sem destino.
 */
export async function getEmailsCobranca(cliente: { id: string; emailsFaturamento?: string[] | null; email?: string | null }): Promise<string[]> {
  const dedicados = [...new Set((cliente.emailsFaturamento ?? []).map((e) => e.trim()).filter(Boolean))];
  if (dedicados.length > 0) return dedicados;
  const financeiro = await getEmailsComunicacao(cliente.id, TipoComunicacao.FINANCEIRO);
  if (financeiro.length > 0) return financeiro;
  const principal = await emailContatoPrincipal(cliente.id, cliente.email);
  return principal ? [principal] : [];
}

/** Monta { para, cc } a partir de uma lista de e-mails + os e-mails de cópia do cliente. */
export function montarDestinatarios(emails: string[], cli: { emailsCopia?: string[] | null }): { para: string; cc: string[] } | null {
  const lista = [...new Set(emails.map((e) => e.trim()).filter(Boolean))];
  if (lista.length === 0) return null;
  const [para, ...resto] = lista;
  const cc = [...new Set([...resto, ...ccDoCliente(cli)])].filter((e) => e !== para);
  return { para, cc };
}

// ─────────────────────────────────────────────
// Helpers por módulo
// ─────────────────────────────────────────────

export async function enviarBoleto(contaReceberId: string): Promise<ResultadoEmail> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true } });
  if (!c) return { ok: false, erro: "Conta não encontrada." };
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: c.empresaId } });
  if (!cfg?.notifBoletoEmitido || !c.cliente.emailReceberBoletos) return { ok: false, erro: "Notificação desativada." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  return enviarEmail(c.empresaId, {
    tipo: "BOLETO_EMITIDO", para: dest.para, cc: dest.cc,
    referenciaId: c.id, referenciaTipo: "ContaReceber",
    variaveis: { cliente_nome: c.cliente.nomeFantasia ?? c.cliente.nome, cliente_cnpj: c.cliente.cpfCnpj, valor: formatarMoeda(saldoDaConta(c)), vencimento: c.dataVencimento ? formatarData(c.dataVencimento) : "—", descricao: c.descricao, link_boleto: c.boletoPdfUrl ?? c.boletoUrl ?? "" },
  });
}

export async function enviarLembreteVencimento(contaReceberId: string): Promise<ResultadoEmail> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true } });
  if (!c) return { ok: false, erro: "Conta não encontrada." };
  if (!c.cliente.emailReceberLembretes) return { ok: false, erro: "Cliente não recebe lembretes." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const dias = Math.max(0, diasAteDiaCivil(c.dataVencimento) ?? 0);
  return enviarEmail(c.empresaId, {
    tipo: "LEMBRETE_VENCIMENTO", para: dest.para, cc: dest.cc, referenciaId: c.id, referenciaTipo: "ContaReceber",
    // O que falta pagar (o boleto sai pelo saldo quando já houve recebimento parcial)
    variaveis: { cliente_nome: c.cliente.nomeFantasia ?? c.cliente.nome, valor: formatarMoeda(saldoDaConta(c)), vencimento: c.dataVencimento ? formatarData(c.dataVencimento) : "—", dias_para_vencer: String(dias), descricao: c.descricao, link_boleto: c.boletoPdfUrl ?? "" },
  });
}

export async function enviarConfirmacaoPagamento(contaReceberId: string): Promise<ResultadoEmail> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true } });
  if (!c) return { ok: false, erro: "Conta não encontrada." };
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: c.empresaId } });
  if (!cfg?.notifConfirmacaoPagamento || !c.cliente.emailReceberConfirmacoes) return { ok: false, erro: "Notificação desativada." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  return enviarEmail(c.empresaId, {
    tipo: "CONFIRMACAO_PAGAMENTO", para: dest.para, cc: dest.cc, referenciaId: c.id, referenciaTipo: "ContaReceber",
    variaveis: { cliente_nome: c.cliente.nomeFantasia ?? c.cliente.nome, valor: formatarMoeda(Number(c.valor)), descricao: c.descricao },
  });
}

export async function enviarMedicao(medicaoId: string): Promise<ResultadoEmail> {
  const m = await prisma.medicao.findUnique({ where: { id: medicaoId }, include: { cliente: true } });
  if (!m) return { ok: false, erro: "Medição não encontrada." };
  if (!m.cliente.emailReceberRelatorios) return { ok: false, erro: "Cliente não recebe relatórios." };
  const dest = montarDestinatarios(await getEmailsComunicacao(m.cliente.id, TipoComunicacao.ORDENS), m.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const ref = m.mes ? `${nomeMes(m.mes)}/${m.ano ?? ""}` : (m.numero ?? "");
  const link = m.tokenPublico ? `${baseUrl()}/medicao/${m.tokenPublico}` : "";
  return enviarEmail(m.empresaId, {
    tipo: "MEDICAO_DISPONIVEL", para: dest.para, cc: dest.cc, referenciaId: m.id, referenciaTipo: "Medicao",
    variaveis: { cliente_nome: m.cliente.nomeFantasia ?? m.cliente.nome, mes_referencia: ref, valor: formatarMoeda(Number(m.valorLiquido)), link_documento: link },
  });
}

export async function enviarOrcamento(orcamentoId: string): Promise<ResultadoEmail> {
  const o = await prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { cliente: true, contatoCliente: { select: { email: true, ativo: true } } } });
  if (!o) return { ok: false, erro: "Orçamento não encontrado." };
  if (!o.cliente.emailReceberOrcamentos) return { ok: false, erro: "Cliente não recebe orçamentos." };
  // O contato A/C do orçamento recebe primeiro; os de comunicação de orçamentos vão em cópia
  const aosCuidados = o.contatoCliente?.ativo !== false && o.contatoCliente?.email ? [o.contatoCliente.email] : [];
  const dest = montarDestinatarios([...aosCuidados, ...await getEmailsComunicacao(o.cliente.id, TipoComunicacao.ORCAMENTOS)], o.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const r = await enviarEmail(o.empresaId, {
    tipo: "ORCAMENTO_ENVIADO", para: dest.para, cc: dest.cc, referenciaId: o.id, referenciaTipo: "Orcamento",
    variaveis: { cliente_nome: o.cliente.nomeFantasia ?? o.cliente.nome, cliente_cnpj: o.cliente.cpfCnpj, numero_orcamento: o.codigo, valor: formatarMoeda(Number(o.totalGeral)), link_orcamento: `${baseUrl()}/orcamento/${o.tokenPublico}` },
  });
  return { ...r, para: dest.para, cc: dest.cc };
}

type TipoLembreteOrc = "nao_respondido" | "vencendo" | "vencido" | "aprovado_sem_os";
const TIPO_TPL_ORC: Record<TipoLembreteOrc, string> = {
  nao_respondido: "ORCAMENTO_NAO_RESPONDIDO",
  vencendo: "ORCAMENTO_VENCENDO",
  vencido: "ORCAMENTO_VENCIDO",
  aprovado_sem_os: "ORCAMENTO_APROVADO_SEM_OS",
};

export async function enviarLembreteOrcamento(orcamentoId: string, tipo: TipoLembreteOrc): Promise<ResultadoEmail> {
  const o = await prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { cliente: true } });
  if (!o) return { ok: false, erro: "Orçamento não encontrado." };
  if (!o.cliente.emailReceberOrcamentos) return { ok: false, erro: "Cliente não recebe orçamentos." };
  const dest = montarDestinatarios(await getEmailsComunicacao(o.cliente.id, TipoComunicacao.ORCAMENTOS), o.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const dias = diasAteDiaCivil(o.validadeEm) ?? 0;
  return enviarEmail(o.empresaId, {
    tipo: TIPO_TPL_ORC[tipo], para: dest.para, cc: dest.cc, referenciaId: o.id, referenciaTipo: "Orcamento",
    variaveis: { cliente_nome: o.cliente.nomeFantasia ?? o.cliente.nome, numero_orcamento: o.codigo, valor: formatarMoeda(Number(o.totalGeral)), dias_para_vencer: String(Math.max(0, dias)), data_aprovacao: o.assinadoEm ? formatarData(o.assinadoEm) : "", link_orcamento: `${baseUrl()}/orcamento/${o.tokenPublico}` },
  });
}

export async function enviarOS(ordemServicoId: string, tipo: "aberta" | "concluida"): Promise<ResultadoEmail> {
  const os = await prisma.ordemServico.findUnique({ where: { id: ordemServicoId }, include: { cliente: true } });
  if (!os) return { ok: false, erro: "OS não encontrada." };
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: os.empresaId } });
  const toggle = tipo === "concluida" ? cfg?.notifOsConcluida : cfg?.notifOsAberta;
  if (!toggle || !os.cliente.emailReceberOs) return { ok: false, erro: "Notificação desativada." };
  const dest = montarDestinatarios(await getEmailsComunicacao(os.cliente.id, TipoComunicacao.ORDENS), os.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  return enviarEmail(os.empresaId, {
    tipo: tipo === "concluida" ? "OS_CONCLUIDA" : "OS_CONCLUIDA", para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
    variaveis: { cliente_nome: os.cliente.nomeFantasia ?? os.cliente.nome, numero_os: os.numero, link_documento: "" },
  });
}

/**
 * Compras: o Pedido de Compra (sem preços) ao e-mail do fornecedor do cadastro, com o link público
 * do PC (o fornecedor abre/imprime sem login e responde com preço, validade e prazo).
 */
export async function enviarPedidoCompra(pedidoId: string): Promise<ResultadoEmail> {
  const p = await prisma.pedidoCompraInterno.findUnique({ where: { id: pedidoId }, include: { fornecedor: { select: { nome: true, email: true } } } });
  if (!p) return { ok: false, erro: "Pedido não encontrado." };
  const para = p.fornecedor?.email?.trim();
  if (!p.fornecedor) return { ok: false, erro: "Escolha o fornecedor do pedido." };
  if (!para) return { ok: false, erro: `O fornecedor ${p.fornecedor.nome} não tem e-mail no cadastro.` };
  const r = await enviarEmail(p.empresaId, {
    tipo: "PEDIDO_COMPRA", para, referenciaId: p.id, referenciaTipo: "PedidoCompraInterno",
    variaveis: {
      fornecedor_nome: p.fornecedor.nome, numero_pedido: p.numero,
      prazo_necessario: p.prazoNecessario ? ` (necessário até ${formatarData(p.prazoNecessario)})` : "",
      link_pedido: `${baseUrl()}/pedido-compra/${p.tokenPublico}`,
    },
  });
  return { ...r, para };
}
