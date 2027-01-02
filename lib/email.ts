import { modeloAtual } from "@/lib/relatorio-envio/modelo";
import { mandarPeloProvedor } from "@/lib/email-provedor";
import { descricaoParaCobranca, saldoDaConta } from "@/lib/financeiro/parcelas";
import { aPagarDaFatura } from "@/lib/financeiro/retencoes";
import { serieDaConta } from "@/lib/financeiro/serie";
import { numeroDoOrcamentoParaOCliente } from "@/lib/orcamentos/proposta";
import { valorComFrequencia } from "@/lib/orcamentos/valor-da-negociacao";
import { TipoContato, TipoComunicacao, CanalComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { emailContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { TEMPLATES_PADRAO, substituirVariaveis, substituirVariaveisHtml, montarEmailHtml, quadroDeDados, quadroDeValores, textoPrazo, blocoPixDoBoleto, blocoPixDaEmpresa, listaDeCobrancas, CID_LOGO, type DadosEmpresaEmail } from "@/lib/email-templates";
import { SELECT_EMPRESA_EMAIL, empresaDoEmail } from "@/lib/email-empresa";
import { formatarCpfCnpj, formatarMoeda, formatarData, nomeMes } from "@/lib/utils";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { chaveDiaCivil, chaveHojeBR, diasAteDiaCivil } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { pdfDoDataUrl } from "@/lib/financeiro/boleto-situacao";
import { linkDoBoleto } from "@/lib/financeiro/boleto-link";
import { SELECT_ACESSO_DO_AVISO, acessoEncerrado, recebeAvisoDoLocal, type AlvoDoAviso } from "@/lib/portal/avisos-local";
import { modeloDaEtapa } from "@/lib/financeiro/regua-cobranca";
import { deQuem, motivoNaoUsarRemetente } from "@/lib/email-remetente";
import { amostraParaLer } from "@/lib/email-variaveis";
import { grupoDoTipo, MSG_NINGUEM_RECEBE, semQuemParou } from "@/lib/mensagens/parar";
import { apiDeAvisos, paginaDeAvisos, tokenDeAvisos } from "@/lib/mensagens/parar-link";
import { quemParou } from "@/lib/mensagens/parar-server";

export interface ResultadoEmail {
  ok: boolean; erro?: string; para?: string; cc?: string[];
  /** Ninguém para receber (inclusive quem parou de receber este aviso): não é falha do envio */
  semDestinatario?: boolean;
}

/** O endereço do sistema (links nos e-mails que saem sem um pedido do navegador, ex.: o relatório automático) */
export function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || "").replace(/\/$/, "");
}

async function carregarConfig(empresaId: string) {
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId } });
  if (!cfg) return null;
  const apiKey = descriptografar(cfg.apiKey);
  // Caçada CF4-1: o "Responder para" gravado vazio ("") conta como não configurado (cai no do pedido ou no da empresa)
  return { ...cfg, replyTo: cfg.replyTo?.trim() || null, apiKeyDecrypted: apiKey, completo: !!(cfg.ativo && apiKey && cfg.remetente) };
}

/** A chave do Resend da empresa, só para consultar o que já foi enviado (null: sem chave) */
export const chaveDoCorreio = async (empresaId: string): Promise<string | null> => (await carregarConfig(empresaId))?.apiKeyDecrypted || null;

export async function emailConfigAtiva(empresaId: string): Promise<boolean> {
  const c = await carregarConfig(empresaId);
  return !!c?.completo;
}

/** Altura do logo no e-mail (40 px) em dobro, para telas de alta densidade */
const ALTURA_LOGO_EMAIL = 80;

/**
 * O logo do cadastro (data URL de até 2 MB) vira um PNG pequeno, anexo em linha (cid): a imagem `data:` o Gmail e o
 * Outlook bloqueiam, e o e-mail ficava pesado. Ilegível ou sem logo: null (o e-mail sai só com o nome).
 */
export async function logoEmLinha(logo: string | null | undefined): Promise<Buffer | null> {
  const m = logo ? /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i.exec(logo.trim()) : null;
  if (!m) return null;
  try {
    const sharp = (await import("sharp")).default;
    return await sharp(Buffer.from(m[1], "base64"), { failOn: "none" }).rotate().resize({ height: ALTURA_LOGO_EMAIL, withoutEnlargement: true }).png().toBuffer();
  } catch {
    return null;
  }
}

/** A empresa como sai no e-mail: os dados do cadastro, a cor e o logo (os do portal quando houver; Varredura POR-12) */
async function visualDaEmpresa(empresaId: string) {
  const [empresa, visual] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_EMAIL }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { portalCorPrimaria: true, portalLogo: true } }),
  ]);
  return empresa && { empresa, dados: empresaDoEmail(empresa), cor: visual?.portalCorPrimaria, logoDoCadastro: visual?.portalLogo || empresa.logo };
}
/** `pararUrl`: o link "Parar de receber" do rodapé, só no aviso opcional */
type VisualDaEmpresa = NonNullable<Awaited<ReturnType<typeof visualDaEmpresa>>> & { pararUrl?: string | null };

/** O assunto e o corpo com as variáveis trocadas, no layout da empresa, com o botão do modelo e o logo em linha */
async function montarMensagem(v: VisualDaEmpresa, tipo: string, assuntoBase: string, corpoBase: string, p: { variaveis: Record<string, string>; valores?: { rotulo: string; valor: string }[]; dados?: { rotulo: string; valor: string | null | undefined }[] }) {
  const def = TEMPLATES_PADRAO.find((t) => t.tipo === tipo);
  const vars: Record<string, string> = {
    empresa_nome: v.dados.nome,
    empresa_telefone: v.dados.telefone ?? "",
    empresa_email: v.empresa.email ?? "",
    empresa_site: v.empresa.site ?? "",
    ...p.variaveis,
  };
  const botaoUrl = def?.botaoVar ? vars[def.botaoVar] : undefined;
  const corpoHtml = substituirVariaveisHtml(corpoBase, vars) + quadroDeDados(p.dados) + quadroDeValores(p.valores);
  const logo = await logoEmLinha(v.logoDoCadastro);
  const html = montarEmailHtml({
    empresa: v.dados, corpoHtml, botaoLabel: botaoUrl ? def?.botaoLabel : undefined, botaoUrl: botaoUrl || undefined,
    cor: v.cor, logoSrc: logo ? `cid:${CID_LOGO}` : null, pararUrl: v.pararUrl,
  });
  return { assunto: substituirVariaveis(assuntoBase, vars), html, logo };
}

const anexoDoLogo = (logo: Buffer | null) => (logo ? [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: CID_LOGO }] : []);

/**
 * De quem sai: o e-mail fixo do modelo, quando o domínio dele ainda é o verificado da empresa; senão, o de
 * Configurações › E-mail (o domínio pode ter mudado depois: o e-mail não deixa de sair por isso).
 */
function remetenteDoEnvio(cfg: { remetente: string | null; nomeRemetente: string | null }, fixo: string | null | undefined, empresa: string) {
  const usaFixo = !!fixo && !motivoNaoUsarRemetente(fixo, cfg.remetente);
  const endereco = usaFixo ? fixo : cfg.remetente!;
  return { from: deQuem(cfg.nomeRemetente, endereco, empresa), fixo: usaFixo ? fixo : null };
}

/** O botão "Cancelar inscrição" do provedor de e-mail. De um clique só com um destinatário: com cópia, não dá para saber quem clicou */
const cabecalhoParar = (token: string, pessoas: number) => (pessoas === 1
  ? { "List-Unsubscribe": `<${apiDeAvisos(baseUrl(), token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
  : { "List-Unsubscribe": `<${paginaDeAvisos(baseUrl(), token)}>` });

/**
 * A mensagem que `enviarEmail` mandaria com o modelo de hoje (o da empresa ou o padrão), em texto, para quem confirma ler
 * antes: o assunto e cada parágrafo. Sem botão, logo nem rodapé. null: o modelo está desligado.
 */
export async function textoDoEmail(empresaId: string, p: { tipo: string; variaveis: Record<string, string>; dados?: { rotulo: string; valor: string | null | undefined }[] }): Promise<{ assunto: string; paragrafos: string[] } | null> {
  const [visual, salvo] = await Promise.all([visualDaEmpresa(empresaId), prisma.emailTemplate.findUnique({ where: { empresaId_tipo: { empresaId, tipo: p.tipo } } })]);
  const def = TEMPLATES_PADRAO.find((t) => t.tipo === p.tipo), tpl = salvo && modeloAtual(salvo);
  if (!visual || (tpl && !tpl.ativo)) return null;
  const vars = { empresa_nome: visual.dados.nome, empresa_telefone: visual.dados.telefone ?? "", empresa_email: visual.empresa.email ?? "", empresa_site: visual.empresa.site ?? "", ...p.variaveis };
  const corpo = substituirVariaveis(tpl?.corpo ?? def?.corpo ?? "", vars).replace(/<(?:br\s*\/?|\/(?:p|div|li|h\d|tr))>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  return {
    assunto: substituirVariaveis(tpl?.assunto ?? def?.assunto ?? "{{empresa_nome}}", vars),
    paragrafos: [...corpo.split("\n"), ...(p.dados ?? []).filter((d) => d.valor?.trim()).map((d) => `${d.rotulo}: ${d.valor}`)].map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean),
  };
}

/** Envia um e-mail usando um template (tipo) e registra no email_log. */
export async function enviarEmail(empresaId: string, p: {
  tipo: string;
  /** Um endereço ou vários no "Para" (o pacote de documentação vai para mais de um contato). */
  para: string | string[];
  cc?: string[];
  variaveis: Record<string, string>;
  /** Linhas de valor depois do texto (rótulo e valor; a última em destaque). Saem também no modelo que a empresa editou */
  valores?: { rotulo: string; valor: string }[];
  /** Linhas de dado depois do texto (o local e o técnico da visita); a vazia não sai. Saem também no modelo que a empresa editou */
  dados?: { rotulo: string; valor: string | null | undefined }[];
  referenciaId?: string;
  referenciaTipo?: string;
  /**
   * "Responder para" quando a configuração de e-mail da empresa não tem um. Nunca passa por cima
   * do que a empresa configurou — só evita que a resposta do cliente caia no remetente do sistema.
   */
  responderPara?: string | null;
  /** Anotações 01/12 (D3): arquivos anexos (ex.: o contrato vigente no e-mail da renovação da ART) */
  anexos?: { nome: string; conteudo: Uint8Array }[];
  /**
   * Mensagem que não pode sair duas vezes (a régua): o provedor recusa a repetição desta chave por 24 h, também na
   * rodada seguinte. Sem ela, a chave vale só para a nova tentativa deste envio (lib/email-provedor).
   */
  chaveUnica?: string;
  /** Roda imediatamente antes de entregar ao provedor (dali em diante a mensagem pode ter saído), com quem vai receber */
  antesDeEnviar?: (destinos: string[]) => Promise<unknown>;
}): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "E-mail não configurado ou inativo." };
  let destinos = (Array.isArray(p.para) ? p.para : [p.para]).map((e) => (e ?? "").trim()).filter(Boolean);
  if (!destinos.length) return { ok: false, erro: "Destinatário sem e-mail." };

  // Aviso que não é obrigatório: não vai para quem parou de receber, e leva o link para parar
  const grupo = grupoDoTipo(p.tipo);
  const parados = grupo && await quemParou(empresaId, grupo, [...destinos, ...(p.cc ?? [])]);
  let parar: string | null = null;
  if (grupo && parados) {
    const quem = semQuemParou(destinos, p.cc ?? [], parados);
    if (!quem) return { ok: false, erro: MSG_NINGUEM_RECEBE, semDestinatario: true };
    destinos = quem.para; p = { ...p, cc: quem.cc };
    parar = baseUrl() ? tokenDeAvisos({ empresaId, grupo, emails: [...destinos, ...quem.cc] }) : null;
  }

  const visual = await visualDaEmpresa(empresaId);
  if (!visual) return { ok: false, erro: "Empresa não encontrada. Atualize a página." };
  const { empresa } = visual;

  const def = TEMPLATES_PADRAO.find((t) => t.tipo === p.tipo);
  const salvo = await prisma.emailTemplate.findUnique({ where: { empresaId_tipo: { empresaId, tipo: p.tipo } } });
  const tpl = salvo && modeloAtual(salvo);
  if (tpl && !tpl.ativo) return { ok: false, erro: "Template inativo." };

  const { assunto, html, logo } = await montarMensagem({ ...visual, pararUrl: parar && paginaDeAvisos(baseUrl(), parar) }, p.tipo, tpl?.assunto ?? def?.assunto ?? "{{empresa_nome}}", tpl?.corpo ?? def?.corpo ?? "", p);

  let ok = true, erro: string | undefined, provedorId: string | null = null;
  try {
    const { from, fixo } = remetenteDoEnvio(cfg, tpl?.remetenteEmail, visual.dados.nome);
    // A resposta do cliente vai para a empresa: o e-mail fixo do modelo; sem ele, o "Responder para" configurado; sem
    // ele, o de quem chama (ex.: o comprador); sem os dois, o e-mail do cadastro da empresa. Nunca o remetente do
    // sistema (Varredura EML-02)
    const replyTo = fixo ?? cfg.replyTo ?? (p.responderPara?.trim() || empresa.email?.trim() || undefined);
    const anexos = [
      ...(p.anexos ?? []).map((a) => ({ filename: a.nome, content: Buffer.from(a.conteudo) })),
      ...anexoDoLogo(logo),
    ];
    const attachments = anexos.length ? anexos : undefined;
    const mensagem = { from, to: destinos.length === 1 ? destinos[0] : destinos, cc: p.cc?.length ? p.cc : undefined, replyTo, subject: assunto, html, attachments, headers: parar ? cabecalhoParar(parar, destinos.length + (p.cc?.length ?? 0)) : undefined } as any;
    await p.antesDeEnviar?.([...destinos, ...(p.cc ?? [])]);
    const res = await mandarPeloProvedor(cfg.apiKeyDecrypted!, mensagem, p.chaveUnica);
    if (!res.ok) { ok = false; erro = res.erro; } else provedorId = res.id ?? null;
  } catch (e: any) { ok = false; erro = e?.message ?? "E-mail não enviado. Tente de novo."; }

  // O e-mail já saiu: falhar ao registrar não pode virar "não enviado", senão quem chama manda outro
  await prisma.emailLog.create({
    data: { empresaId, para: [...destinos, ...(p.cc ?? [])].join(", "), assunto, templateId: tpl?.id ?? null, referenciaId: p.referenciaId ?? null, referenciaTipo: p.referenciaTipo ?? null, status: ok ? "ENVIADO" : "ERRO", erro: erro ?? null, provedorId },
  }).catch((e) => console.error("[email] registro", (e as Error)?.message));

  return { ok, erro, para: destinos.join(", "), cc: p.cc };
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
  /** O mesmo aviso, mandado de novo pela rotina: o provedor não entrega duas vezes */
  chaveUnica?: string,
): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "E-mail não configurado ou inativo." };
  const from = deQuem(cfg.nomeRemetente, cfg.remetente!);
  return mandarPeloProvedor(cfg.apiKeyDecrypted!, { from, to: para, replyTo: cfg.replyTo ?? undefined, subject: assunto, html }, chaveUnica);
}

/** Envia um e-mail de teste para um destinatário. */
export async function enviarEmailTeste(empresaId: string, para: string): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "Preencha API Key e remetente e ative os e-mails." };
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_EMAIL });
  const dados: DadosEmpresaEmail = empresa ? empresaDoEmail(empresa) : { nome: "Frivo" };
  const html = montarEmailHtml({ empresa: dados, corpoHtml: "<p>Este é um <strong>e-mail de teste</strong>. Se ele chegou, a configuração do Resend está funcionando.</p>" });
  const from = deQuem(cfg.nomeRemetente, cfg.remetente!, dados.nome);
  return mandarPeloProvedor(cfg.apiKeyDecrypted!, { from, to: para, replyTo: cfg.replyTo ?? undefined, subject: "Teste de configuração · Frivo", html });
}

/**
 * "Enviar um teste para mim" do editor de modelos: o que está na tela (salvo ou não), com os dados de exemplo no lugar
 * das variáveis, no layout e com o remetente de verdade. Não grava no histórico de envios: nenhum cliente recebeu nada.
 */
export async function enviarTesteDoModelo(empresaId: string, para: string, m: { tipo: string; assunto: string; corpo: string; remetenteEmail?: string | null }): Promise<ResultadoEmail> {
  const cfg = await carregarConfig(empresaId);
  if (!cfg?.completo) return { ok: false, erro: "E-mail não configurado ou inativo. Preencha a chave e o remetente em Configurações › E-mail." };
  const visual = await visualDaEmpresa(empresaId);
  if (!visual) return { ok: false, erro: "Empresa não encontrada. Atualize a página." };
  // Os dados da empresa são os dela; do exemplo, só os do cliente e do documento
  const exemplo = Object.fromEntries(Object.entries(amostraParaLer(m.tipo)).filter(([v]) => !v.startsWith("empresa_")));
  const { assunto, html, logo } = await montarMensagem(visual, m.tipo, m.assunto, m.corpo, { variaveis: exemplo });
  const { from, fixo } = remetenteDoEnvio(cfg, m.remetenteEmail, visual.dados.nome);
  try {
    const anexos = anexoDoLogo(logo);
    const res = await mandarPeloProvedor(cfg.apiKeyDecrypted!, {
      from, to: para, replyTo: fixo ?? cfg.replyTo ?? undefined, subject: `[Teste] ${assunto}`, html, attachments: anexos.length ? anexos : undefined,
    });
    return res.ok ? { ok: true, para } : res;
  } catch (e: any) { return { ok: false, erro: e?.message ?? "E-mail não enviado. Tente de novo." }; }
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
export async function getContatosPorTipo(clienteId: string, tipo: TipoContato, filtro?: { comunicacao: TipoComunicacao; alvo?: AlvoDoAviso }): Promise<string[]> {
  const contatos = await prisma.contatoCliente.findMany({
    where: { clienteId, tipo, ativo: true, NOT: { email: null } },
    orderBy: [{ principal: "desc" }, { nome: "asc" }],
    select: { email: true, ...SELECT_ACESSO_DO_AVISO, locaisPortal: { select: { unidadeId: true } } },
  });
  // Avisos por local (#607, item g): o Usuário de local só recebe o que é do local dele (lib/portal/avisos-local)
  const doAviso = filtro ? contatos.filter((c) => recebeAvisoDoLocal(paraAviso(c), filtro.comunicacao, filtro.alvo)) : contatos;
  const emails = [...new Set(doAviso.map((c) => (c.email ?? "").trim()).filter((e) => e !== ""))];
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
  /** De onde é o aviso (o local da OS, do orçamento...). Sem ele, é do cliente inteiro: o Usuário de local não recebe */
  alvo?: AlvoDoAviso,
): Promise<{ contatoId: string; nome: string; email: string | null; whatsapp: string | null; canal: CanalComunicacao }[]> {
  return (await preferenciasDoAssunto(clienteId, tipo))
    .filter((p) => recebeAvisoDoLocal(paraAviso(p.contato), tipo, alvo))
    .map((p) => ({ contatoId: p.contatoId, nome: p.contato.nome, email: p.contato.email, whatsapp: p.contato.whatsapp, canal: p.canal }));
}

/** Os contatos marcados no assunto, com o papel e os locais do portal (para o filtro de avisos por local) */
function preferenciasDoAssunto(clienteId: string, tipo: TipoComunicacao) {
  return prisma.comunicacaoPreferencia.findMany({
    where: { clienteId, tipo, contato: { ativo: true } },
    include: { contato: { select: { nome: true, email: true, whatsapp: true, principal: true, ...SELECT_ACESSO_DO_AVISO, locaisPortal: { select: { unidadeId: true } } } } },
    orderBy: { contato: { principal: "desc" } },
  });
}

const paraAviso = (c: { papelPortal?: string | null; senha?: string | null; acessoBloqueadoEm?: Date | null; locaisPortal?: { unidadeId: string }[] | null }) => ({ papelPortal: c.papelPortal ?? null, saiu: acessoEncerrado(c), locais: (c.locaisPortal ?? []).map((l) => l.unidadeId) });

/**
 * E-mails que devem receber um tipo de comunicação (canais EMAIL ou AMBOS).
 * Se houver configuração explícita na aba Comunicação, ela é respeitada; caso
 * contrário, cai no roteamento legado por TipoContato (com fallback para o
 * e-mail principal do cliente).
 */
export async function getEmailsComunicacao(clienteId: string, tipo: TipoComunicacao, alvo?: AlvoDoAviso): Promise<string[]> {
  const prefs = await preferenciasDoAssunto(clienteId, tipo);
  // Com a aba Comunicação configurada, ela vale, mesmo que o filtro por local deixe a lista vazia (não cai no legado)
  if (prefs.length > 0) {
    return [...new Set(
      prefs
        .filter((p) => recebeAvisoDoLocal(paraAviso(p.contato), tipo, alvo))
        .filter((p) => p.canal === CanalComunicacao.EMAIL || p.canal === CanalComunicacao.AMBOS)
        .map((p) => (p.contato.email ?? "").trim())
        .filter((e) => e !== ""),
    )];
  }
  return getContatosPorTipo(clienteId, LEGADO_POR_COMUNICACAO[tipo], { comunicacao: tipo, alvo });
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

/**
 * O link do boleto nos e-mails: o do banco, quando ele entrega um; o do Inter (que só entrega o PDF pela
 * API) é um link assinado do Frivo para o boleto atual. Boleto que não vale mais: sem link.
 */
function linkBoletoDaConta(c: { id: string; boletoId: string | null; boletoStatus: string | null; boletoPdfUrl: string | null; boletoUrl: string | null }): string {
  if (c.boletoStatus && c.boletoStatus !== "EMITIDO") return "";
  return c.boletoPdfUrl || c.boletoUrl || linkDoBoleto(baseUrl(), c);
}

/**
 * Como o cliente paga a cobrança do lembrete: o botão do boleto; sem boleto, a chave Pix da empresa (a mesma do portal).
 * Nunca os dois: com boleto em aberto, um Pix na chave da empresa não daria baixa nele.
 */
async function comoPagar(c: Parameters<typeof linkBoletoDaConta>[0] & { empresaId: string }) {
  const link = linkBoletoDaConta(c);
  if (link) return { link_boleto: link, pix_empresa: "" };
  const empresa = await prisma.empresa.findUnique({ where: { id: c.empresaId }, select: { pixChave: true } });
  return { link_boleto: "", pix_empresa: blocoPixDaEmpresa(empresa?.pixChave) };
}

/** O link do boleto que ainda vale no banco ("" = a conta não tem): o lembrete dos Inadimplentes leva o de cada conta */
export const linkDoBoletoEmAberto = (c: Parameters<typeof linkBoletoDaConta>[0]): string => (c.boletoStatus === "EMITIDO" ? linkBoletoDaConta(c) : "");

/**
 * O boleto ao cliente, com o PDF do banco em anexo e a linha digitável no corpo. Automático (depois da
 * emissão): só com "Boleto emitido" ligado nas configurações de e-mail. Manual (o botão da janela do
 * boleto): não depende dessa chave. Nos dois, vale a preferência do cliente. Sem PDF nem linha
 * digitável (o banco ainda emitindo), não manda: a rotina tenta de novo.
 */
export async function enviarBoleto(contaReceberId: string, o: { manual?: boolean } = {}): Promise<ResultadoEmail> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } } } });
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  if (c.boletoStatus && c.boletoStatus !== "EMITIDO") return { ok: false, erro: "Este boleto não vale mais no banco." };
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: c.empresaId } });
  if (!o.manual && !cfg?.notifBoletoEmitido) return { ok: false, erro: "Notificação desativada." };
  if (!c.cliente) return { ok: false, erro: MSG_SEM_CLIENTE };
  if (!c.cliente.emailReceberBoletos) return { ok: false, erro: o.manual ? "O cliente não recebe boletos por e-mail (cadastro do cliente)." : "Notificação desativada." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };

  // O PDF do banco (a segunda via); o banco ainda emitindo: segue com a linha digitável, se já houver
  let pdf: Uint8Array | null = null;
  if (c.boletoId && c.boletoStatus === "EMITIDO") {
    try { pdf = new Uint8Array(pdfDoDataUrl(await adaptadorDoBoleto(c.boletoBanco).pdf(c.empresaId, c.boletoId))); } catch { pdf = null; }
  }
  const linha = c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? "";
  if (c.boletoId && !pdf && !linha) return { ok: false, erro: "O banco ainda não entregou o boleto. Tente de novo em instantes." };

  return enviarEmail(c.empresaId, {
    tipo: "BOLETO_EMITIDO", para: dest.para, cc: dest.cc,
    referenciaId: c.id, referenciaTipo: "ContaReceber",
    variaveis: {
      cliente_nome: nomeExibido(c.cliente), cliente_cnpj: formatarCpfCnpj(c.cliente.cpfCnpj), valor: formatarMoeda(saldoDaConta(c)),
      vencimento: (c.boletoVencimento ?? c.dataVencimento) ? formatarData((c.boletoVencimento ?? c.dataVencimento)!) : "—",
      descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }), link_boleto: linkBoletoDaConta(c), linha_digitavel: linha || "—",
      pix_boleto: blocoPixDoBoleto(c.boletoStatus === "EMITIDO" ? c.boletoPixCopiaECola : null),
    },
    anexos: pdf ? [{ nome: `boleto-${c.numero.replace(/[^\w.-]/g, "")}.pdf`, conteudo: pdf }] : undefined,
  });
}

export async function enviarLembreteVencimento(contaReceberId: string): Promise<ResultadoEmail> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } } } });
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  if (!c.cliente) return { ok: false, erro: MSG_SEM_CLIENTE };
  if (!c.cliente.emailReceberLembretes) return { ok: false, erro: "Cliente não recebe lembretes." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const faltam = diasAteDiaCivil(c.dataVencimento) ?? 0, dias = Math.max(0, faltam);
  // "vence hoje", "amanhã", "em 3 dias" pronto para a frase; o número continua para os modelos editados pela empresa
  // FX-28: a cobrança que já venceu sai como "em atraso" (antes, "vence hoje" semanas depois do vencimento)
  return enviarEmail(c.empresaId, {
    tipo: faltam < 0 ? "COBRANCA_ATRASO" : "LEMBRETE_VENCIMENTO", para: dest.para, cc: dest.cc, referenciaId: c.id, referenciaTipo: "ContaReceber",
    // O que falta pagar (o boleto sai pelo saldo quando já houve recebimento parcial)
    variaveis: { cliente_nome: nomeExibido(c.cliente), valor: formatarMoeda(saldoDaConta(c)), vencimento: c.dataVencimento ? formatarData(c.dataVencimento) : "—", dias_em_atraso: String(Math.max(0, -faltam)), dias_para_vencer: String(dias), prazo_vencimento: textoPrazo(dias), descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }), ...(await comoPagar(c)) },
  });
}

/**
 * Cobrança C2: o lembrete da régua de cobrança (lib/financeiro/regua-cobranca). Até o vencimento, o modelo "Lembrete de
 * vencimento"; depois, o "Cobrança em atraso". Os destinatários são os da cobrança (os mesmos do boleto) e a preferência
 * "receber lembretes" do cliente vale. Só LÊ o boleto (o link, quando há): a emissão não muda.
 */
export async function enviarLembreteRegua(contaReceberId: string, etapa: number, unico?: { chaveUnica: string; antesDeEnviar: (para: string) => Promise<unknown> }): Promise<ResultadoEmail & { semDestinatario?: boolean }> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, include: { cliente: true, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } } } });
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  if (!c.cliente) return { ok: false, erro: MSG_SEM_CLIENTE, semDestinatario: true };
  if (!c.cliente.emailReceberLembretes) return { ok: false, erro: "O cliente não recebe lembretes por e-mail (cadastro do cliente).", semDestinatario: true };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "O cliente não tem e-mail de cobrança.", semDestinatario: true };
  const dias = diasAteDiaCivil(c.dataVencimento) ?? 0;
  // O boleto que venceu em fim de semana ou feriado ainda pode ser pago sem juros: não é cobrança em atraso
  const semJuros = c.dataVencimento ? textoSemJuros(chaveDiaCivil(c.dataVencimento), chaveHojeBR(), cobradaPorBoleto(c), await feriadosDaEmpresa(prisma, c.empresaId)) : null;
  const vencida = dias < 0 && !semJuros;
  const r = await enviarEmail(c.empresaId, {
    // FX-28: o lembrete "no dia" que só sai no dia seguinte já é cobrança em atraso
    tipo: modeloDaEtapa(vencida ? Math.max(1, etapa) : Math.min(0, etapa)), para: dest.para, cc: dest.cc, referenciaId: c.id, referenciaTipo: "ContaReceber",
    ...(unico ? { chaveUnica: unico.chaveUnica, antesDeEnviar: (destinos: string[]) => unico.antesDeEnviar(destinos.join(", ")) } : {}),
    variaveis: {
      cliente_nome: nomeExibido(c.cliente), valor: formatarMoeda(saldoDaConta(c)),
      // Lida depois do vencimento ("vence hoje (10/04/2027…)"), a data precisa da explicação
      vencimento: c.dataVencimento ? [formatarData(c.dataVencimento), semJuros && dias < 0 ? `dia sem banco: ${semJuros}` : semJuros].filter(Boolean).join(", ") : "—",
      dias_para_vencer: String(Math.max(0, dias)), prazo_vencimento: textoPrazo(Math.max(0, dias)), dias_em_atraso: String(Math.max(0, -dias)),
      descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }), ...(await comoPagar(c)),
    },
  });
  // Para quem foi (o histórico da parcela mostra)
  return r;
}

/**
 * "Enviar cobrança por e-mail" da linha da conta (prova de 22/12, como no Conta Azul: o e-mail sai pelo sistema, não
 * pelo programa de e-mail de quem usa). O mesmo envio da régua: até o vencimento, o modelo "Lembrete de vencimento";
 * vencida, o "Cobrança em atraso", com os destinatários da cobrança e a preferência "receber lembretes" do cliente.
 */
export async function enviarCobrancaManual(contaReceberId: string): Promise<ResultadoEmail & { semDestinatario?: boolean }> {
  const c = await prisma.contaReceber.findUnique({ where: { id: contaReceberId }, select: { dataVencimento: true } });
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  return enviarLembreteRegua(contaReceberId, etapaDaCobrancaManual(c.dataVencimento));
}

/** A etapa da régua que a cobrança manual usa: 0 até o vencimento (lembrete); depois, os dias de atraso (cobrança) */
export function etapaDaCobrancaManual(vencimento: Date | null): number {
  return Math.max(0, -(diasAteDiaCivil(vencimento) ?? 0));
}

/**
 * Enviar lembrete dos Inadimplentes (à mão): uma mensagem com as contas vencidas escolhidas, o total e como pagar: o link do
 * boleto de cada conta e, na que não tem boleto, a chave PIX da empresa. Destinatários e preferência "receber lembretes" iguais aos da régua. `contas`: já conferidas por quem chama.
 */
export async function enviarLembreteContasVencidas(empresaId: string, clienteId: string, contas: string[]): Promise<ResultadoEmail> {
  const [cliente, empresa, abertas] = await Promise.all([
    prisma.cliente.findFirst({ where: { id: clienteId, empresaId } }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { pixChave: true } }),
    prisma.contaReceber.findMany({
      where: { id: { in: contas }, empresaId, clienteId, excluidaEm: null }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
      include: { recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } } },
    }),
  ]);
  if (!cliente || !abertas.length) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  if (!cliente.emailReceberLembretes) return { ok: false, erro: "O cliente não recebe lembretes por e-mail (cadastro do cliente)." };
  const dest = montarDestinatarios(await getEmailsCobranca(cliente), cliente);
  if (!dest) return { ok: false, erro: "O cliente não tem e-mail de cobrança." };
  const total = abertas.reduce((s, c) => s + Math.round(saldoDaConta(c) * 100), 0) / 100;
  const r = await enviarEmail(empresaId, {
    tipo: "LEMBRETE_CONTAS_VENCIDAS", para: dest.para, cc: dest.cc, referenciaId: abertas[0].id, referenciaTipo: "ContaReceber",
    variaveis: {
      cliente_nome: nomeExibido(cliente), total_pendente: formatarMoeda(total),
      // A chave Pix só quando alguma das contas não tem boleto
      pix_empresa: abertas.every(linkDoBoletoEmAberto) ? "" : blocoPixDaEmpresa(empresa?.pixChave),
      lista_pendencias: listaDeCobrancas(abertas.map((c) => ({
        descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }), numero: c.numero,
        valor: formatarMoeda(saldoDaConta(c)), vencimento: c.dataVencimento ? formatarData(c.dataVencimento) : "—",
        ...(linkDoBoletoEmAberto(c) && { link: linkDoBoletoEmAberto(c) }),
      }))),
    },
  });
  if (r.ok) await registrarNasOutrasContas(empresaId, abertas.map((c) => c.id));
  return r;
}

/**
 * Um e-mail só, com várias contas: o registro do envio, que nasce na primeira, vale para todas. É por ele que a régua sabe
 * que a conta já teve e-mail hoje. O e-mail já saiu: se a cópia falhar, o envio continua dado como feito.
 */
async function registrarNasOutrasContas(empresaId: string, [primeira, ...outras]: string[]): Promise<void> {
  if (!outras.length) return;
  try {
    const registro = await prisma.emailLog.findFirst({ where: { empresaId, referenciaId: primeira, referenciaTipo: "ContaReceber" }, orderBy: { enviadoEm: "desc" } });
    if (!registro) return;
    const { id: _id, ...dados } = registro;
    await prisma.emailLog.createMany({ data: outras.map((referenciaId) => ({ ...dados, referenciaId })) });
  } catch (e) {
    console.error("[email] registro do lembrete nas outras contas", (e as Error)?.message);
  }
}

/** As contas de UM cliente num e-mail só. Só lib/financeiro/confirmacao-pagamento chama: lá ficam o prazo e as importadas */
export async function enviarConfirmacaoPagamento(ids: string[]): Promise<ResultadoEmail> {
  const contas = await prisma.contaReceber.findMany({ where: { id: { in: ids } }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], include: { cliente: true, recebimentos: { where: { estornadoEm: null }, orderBy: { data: "asc" }, select: { data: true, formaPagamento: true, valor: true, jurosMulta: true, desconto: true } }, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } } } });
  const c = contas[0];
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: c.empresaId } });
  if (!cfg?.notifConfirmacaoPagamento || !c.cliente?.emailReceberConfirmacoes) return { ok: false, erro: "Notificação desativada." };
  const dest = montarDestinatarios(await getEmailsCobranca(c.cliente), c.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const linhas = contas.map((x) => ({ total: valoresDoRecibo(x).total, descricao: descricaoParaCobranca({ descricao: x.descricao, ...serieDaConta(x) }) }));
  const total = formatarMoeda(linhas.reduce((s, l) => s + Math.round(l.total * 100), 0) / 100);
  const varias = linhas.length > 1;
  return enviarEmail(c.empresaId, {
    tipo: "CONFIRMACAO_PAGAMENTO", para: dest.para, cc: dest.cc, referenciaId: c.id, referenciaTipo: "ContaReceber",
    variaveis: { cliente_nome: nomeExibido(c.cliente), valor: total, descricao: varias ? `${linhas.length} cobranças` : linhas[0].descricao },
    valores: varias ? [...linhas.map((l) => ({ rotulo: l.descricao, valor: formatarMoeda(l.total) })), { rotulo: "Total", valor: total }] : undefined,
  });
}

export async function enviarMedicao(medicaoId: string): Promise<ResultadoEmail> {
  const m = await prisma.medicao.findUnique({ where: { id: medicaoId }, include: { cliente: true } });
  if (!m) return { ok: false, erro: "Fatura não encontrada. Atualize a página." };
  if (!m.cliente.emailReceberRelatorios) return { ok: false, erro: "Cliente não recebe relatórios." };
  const dest = montarDestinatarios(await getEmailsComunicacao(m.cliente.id, TipoComunicacao.ORDENS), m.cliente);
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const ref = m.mes ? `${nomeMes(m.mes)}/${m.ano ?? ""}` : (m.numero ?? "");
  const link = m.tokenPublico ? `${baseUrl()}/medicao/${m.tokenPublico}` : "";
  const pagar = aPagarDaFatura(m);
  const r = await enviarEmail(m.empresaId, {
    tipo: "MEDICAO_DISPONIVEL", para: dest.para, cc: dest.cc, referenciaId: m.id, referenciaTipo: "Medicao",
    variaveis: { cliente_nome: nomeExibido(m.cliente), mes_referencia: ref, valor: formatarMoeda(Number(m.valorLiquido)), link_documento: link },
    valores: pagar ? [
      { rotulo: "Valor da fatura", valor: formatarMoeda(pagar.fatura) }, { rotulo: "Impostos retidos", valor: `- ${formatarMoeda(pagar.retido)}` },
      { rotulo: "Valor a pagar", valor: formatarMoeda(pagar.aPagar) },
    ] : undefined,
  });
  // SEG-12: o link enviado vale 180 dias a partir deste envio (lib/publico/validade)
  if (r.ok && link) await prisma.medicao.update({ where: { id: m.id }, data: { linkEnviadoEm: new Date() } }).catch(() => {});
  return r;
}

/** Quem recebe o orçamento e os lembretes dele: o contato A/C primeiro; os de comunicação de orçamentos, em cópia */
async function destinatariosDoOrcamento(o: { unidadeId: string | null; cliente: { id: string; emailsCopia: string[] }; contatoCliente: { email: string | null; ativo: boolean } | null }) {
  const aosCuidados = o.contatoCliente?.ativo !== false && o.contatoCliente?.email ? [o.contatoCliente.email] : [];
  return montarDestinatarios([...aosCuidados, ...await getEmailsComunicacao(o.cliente.id, TipoComunicacao.ORCAMENTOS, { unidadeId: o.unidadeId })], o.cliente);
}

/** Há a quem mandar o orçamento por e-mail (o contato A/C, a aba Comunicação ou o cadastro)? */
export async function orcamentoTemEmail(empresaId: string, orcamentoId: string): Promise<boolean> {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, include: { cliente: true, contatoCliente: { select: { email: true, ativo: true } } } });
  return !!o && !!(await destinatariosDoOrcamento(o));
}

/** O e-mail do orçamento como ele sai agora: para quem, o modelo e as variáveis */
export interface EmailDoOrcamento { empresaId: string; para: string; cc: string[]; tipo: string; variaveis: Record<string, string> }

export async function emailDoOrcamento(orcamentoId: string): Promise<EmailDoOrcamento | { erro: string }> {
  const o = await prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { cliente: true, contatoCliente: { select: { email: true, ativo: true } } } });
  if (!o) return { erro: "Orçamento não encontrado. Atualize a página." };
  if (!o.cliente.emailReceberOrcamentos) return { erro: "Cliente não recebe orçamentos." };
  const dest = await destinatariosDoOrcamento(o);
  if (!dest) return { erro: "Destinatário sem e-mail." };
  return {
    empresaId: o.empresaId, para: dest.para, cc: dest.cc, tipo: o.status === "APROVADO" && o.dataVenda ? "VENDA_ENVIADA" : "ORCAMENTO_ENVIADO",
    variaveis: { cliente_nome: nomeExibido(o.cliente), cliente_cnpj: formatarCpfCnpj(o.cliente.cpfCnpj), numero_orcamento: numeroDoOrcamentoParaOCliente(o.codigo), valor: valorComFrequencia(o), link_orcamento: `${baseUrl()}/orcamento/${o.tokenPublico}` },
  };
}

/** `conferir`: o que a pessoa leu antes de confirmar. A frase devolvida diz o que mudou, e nada sai */
export async function enviarOrcamento(orcamentoId: string, conferir?: () => Promise<string | null>): Promise<ResultadoEmail> {
  const e = await emailDoOrcamento(orcamentoId);
  if ("erro" in e) return { ok: false, erro: e.erro };
  const mudou = await conferir?.();
  if (mudou) return { ok: false, erro: mudou };
  const r = await enviarEmail(e.empresaId, { tipo: e.tipo, para: e.para, cc: e.cc, referenciaId: orcamentoId, referenciaTipo: "Orcamento", variaveis: e.variaveis });
  return { ...r, para: e.para, cc: e.cc };
}

type TipoLembreteOrc = "nao_respondido" | "vencendo" | "vencido" | "aprovado_sem_os";
const TIPO_TPL_ORC: Record<TipoLembreteOrc, string> = {
  nao_respondido: "ORCAMENTO_NAO_RESPONDIDO",
  vencendo: "ORCAMENTO_VENCENDO",
  vencido: "ORCAMENTO_VENCIDO",
  aprovado_sem_os: "ORCAMENTO_APROVADO_SEM_OS",
};

export async function enviarLembreteOrcamento(orcamentoId: string, tipo: TipoLembreteOrc): Promise<ResultadoEmail> {
  const o = await prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { cliente: true, contatoCliente: { select: { email: true, ativo: true } } } });
  if (!o) return { ok: false, erro: "Orçamento não encontrado. Atualize a página." };
  if (!o.cliente.emailReceberOrcamentos) return { ok: false, erro: "Cliente não recebe orçamentos." };
  const dest = await destinatariosDoOrcamento(o); // os mesmos que receberam o orçamento
  if (!dest) return { ok: false, erro: "Destinatário sem e-mail." };
  const dias = diasAteDiaCivil(o.validadeEm) ?? 0;
  const r = await enviarEmail(o.empresaId, {
    tipo: TIPO_TPL_ORC[tipo], para: dest.para, cc: dest.cc, referenciaId: o.id, referenciaTipo: "Orcamento",
    variaveis: { cliente_nome: nomeExibido(o.cliente), numero_orcamento: numeroDoOrcamentoParaOCliente(o.codigo), valor: valorComFrequencia(o), dias_para_vencer: String(Math.max(0, dias)), prazo_vencimento: textoPrazo(Math.max(0, dias)), data_aprovacao: o.assinadoEm ? formatarData(o.assinadoEm) : "", link_orcamento: `${baseUrl()}/orcamento/${o.tokenPublico}` },
  });
  return { ...r, para: dest.para, cc: dest.cc };
}

/**
 * Compras: o Pedido de Compra (sem preços) ao e-mail do fornecedor do cadastro, com o link público
 * do PC (o fornecedor abre/imprime sem login e responde com preço, validade e prazo).
 */
export async function enviarPedidoCompra(pedidoId: string): Promise<ResultadoEmail> {
  const p = await prisma.pedidoCompraInterno.findUnique({ where: { id: pedidoId }, include: { fornecedor: { select: { nome: true, email: true } }, comprador: { select: { email: true } } } });
  if (!p) return { ok: false, erro: "Pedido não encontrado. Atualize a página." };
  const para = p.fornecedor?.email?.trim();
  if (!p.fornecedor) return { ok: false, erro: "Escolha o fornecedor do pedido." };
  if (!para) return { ok: false, erro: `O fornecedor ${p.fornecedor.nome} não tem e-mail no cadastro.` };
  const r = await enviarEmail(p.empresaId, {
    // A cotação volta para quem comprou (sem e-mail dele, o da empresa)
    tipo: "PEDIDO_COMPRA", para, referenciaId: p.id, referenciaTipo: "PedidoCompraInterno", responderPara: p.comprador?.email,
    variaveis: {
      fornecedor_nome: p.fornecedor.nome, numero_pedido: p.numero,
      prazo_necessario: p.prazoNecessario ? ` (necessário até ${formatarData(p.prazoNecessario)})` : "",
      link_pedido: `${baseUrl()}/pedido-compra/${p.tokenPublico}`,
    },
  });
  return { ...r, para };
}
