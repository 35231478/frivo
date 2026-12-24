/**
 * CADASTRO PÚBLICO DA EMPRESA — quem ainda não é cliente entra sozinho pelo /teste-gratis:
 *
 *  1. escolhe o plano, digita o CNPJ (a Receita preenche razão social, e-mail e telefone) e o responsável;
 *  2. o Frivo guarda o PEDIDO (tabela cadastros_publicos) e manda um link de confirmação ao e-mail do responsável;
 *  3. pelo link (24 h, uso único) a pessoa cria a senha: só então nascem a empresa, o 1º administrador e o teste grátis
 *     do plano escolhido, e ela já entra na Implantação.
 *
 * Contra cadastro em massa: limite por IP, por e-mail e por CNPJ; teto de pedidos por dia somando todo mundo; campo
 * escondido e tempo mínimo de preenchimento (robô some sem resposta diferente); e a empresa só nasce com o e-mail
 * confirmado. CNPJ repetido: o de uma empresa que já usa o Frivo é recusado no pedido e de novo na confirmação (CNPJ
 * único no banco). O e-mail que já é login não vira resposta diferente (ninguém descobre quem usa o Frivo): segue a
 * mesma tela e chega a ele um e-mail dizendo que já tem acesso.
 *
 * Desligado até o Edione liberar: sem CADASTRO_PUBLICO=ligado, a página mostra o contato de vendas de antes e a API dá
 * 404. Também desligado sem a cobrança ligada (produção sem a chave do Asaas): a empresa nasceria sem teste e com uso
 * livre para sempre.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { baseUrl } from "@/lib/email";
import { escaparHtml } from "@/lib/email-templates";
import { cobrancaLigada } from "@/lib/assinatura/ligada";
import { reais } from "@/lib/assinatura/regras";
import { comecarTeste } from "@/lib/assinatura/servidor";
import { registrarEvento } from "@/lib/assinatura/cupons-servidor";
import { enviarEmailDoFrivo, type EnviarEmail } from "@/lib/assinatura/avisos-teste";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { emailDeLoginEmUso } from "@/lib/acesso/email-unico";
import { problemaSenha } from "@/lib/acesso/senha";
import { criarEmpresa, formatarCnpj, MSG_CNPJ_EM_USO } from "@/lib/empresa/criar-empresa";
import { consultarCnpj, type DadosCnpj } from "@/lib/cnpj/consulta";
import {
  LIMITE_PEDIDOS_DIA, MSG_CNPJ_JA_CADASTRADO, MSG_CNPJ_NAO_ATIVO, MSG_EMAIL_NAO_ENVIADO, MSG_FORMULARIO_VENCIDO, MSG_LIMITE_DIA,
  MSG_LINK_INVALIDO, MSG_LINK_USADO, MSG_LINK_VENCIDO, TEMPO_MINIMO_MS, VALIDADE_CARIMBO_MS, VALIDADE_LINK_HORAS,
  cadastroSchema, errosDoCadastro, situacaoAceita,
} from "@/lib/cadastro-publico/regras";

/** A chave que libera o cadastro (variável na Vercel) e a cobrança ligada. */
export const cadastroPublicoLigado = (env: NodeJS.ProcessEnv = process.env) =>
  env.CADASTRO_PUBLICO?.trim().toLowerCase() === "ligado" && cobrancaLigada(env);

/** Para onde a pessoa vai depois de entrar: a tela inicial decide (empresa nova: o Início, com os Primeiros passos). */
export const DESTINO_DEPOIS_DO_CADASTRO = "/inicio";

type Falha = { ok: false; status: number; erro: string; erros?: Record<string, string> };

/* ───────────────────────── Carimbo do formulário (tempo mínimo de preenchimento) ───────────────────────── */

const segredo = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "frivo-cadastro-publico";
const assinar = (s: string) => createHmac("sha256", segredo()).update(`cadastro-publico:${s}`).digest("base64url").slice(0, 32);

/** Quando a página abriu, assinado: o robô que posta direto não tem, e o que posta rápido demais é descartado. */
export const carimboDoFormulario = (agora = new Date()) => `${agora.getTime()}.${assinar(String(agora.getTime()))}`;

export function conferirCarimbo(carimbo: string | null | undefined, agora = new Date()): "ok" | "rapido" | "vencido" | "invalido" {
  const [ts, ass] = (carimbo ?? "").split(".");
  if (!ts || !ass || !/^\d{10,16}$/.test(ts)) return "invalido";
  const esperado = Buffer.from(assinar(ts));
  const recebido = Buffer.from(ass);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return "invalido";
  const passou = agora.getTime() - Number(ts);
  if (passou < TEMPO_MINIMO_MS) return "rapido";
  if (passou > VALIDADE_CARIMBO_MS) return "vencido";
  return "ok";
}

/* ───────────────────────── Planos e CNPJ ───────────────────────── */

export interface PlanoDoCadastro {
  id: string; nome: string; descricao: string | null; valorCentavos: number; diasTeste: number;
  limiteTecnicos: number | null; limiteUsuariosEscritorio: number | null; frivoIa: boolean; licitacoes: boolean;
}

/** Os planos que se contratam com teste grátis (ativo, com valor e com dias de teste), na ordem do painel. */
export async function planosDoCadastro(): Promise<PlanoDoCadastro[]> {
  const planos = await prisma.planoFrivo.findMany({
    where: { ativo: true, valorCentavos: { not: null }, diasTeste: { gt: 0 } },
    orderBy: { ordem: "asc" },
    select: { id: true, nome: true, descricao: true, valorCentavos: true, diasTeste: true, limiteTecnicos: true, limiteUsuariosEscritorio: true, frivoIa: true, licitacoes: true },
  });
  return planos.map((p) => ({ ...p, valorCentavos: p.valorCentavos! }));
}

async function empresaComCnpj(cnpj: string) {
  return !!(await prisma.empresa.findFirst({ where: { OR: [{ cnpj: formatarCnpj(cnpj) }, { cnpj }] }, select: { id: true } }));
}

/** A consulta do CNPJ na tela pública: limite por IP, CNPJ de empresa que já usa o Frivo e situação na Receita. */
export async function consultarCnpjDoCadastro(cnpj: string, ip: string | null, consultar: (c: string) => ReturnType<typeof consultarCnpj> = consultarCnpj):
  Promise<{ ok: true; dados: Pick<DadosCnpj, "nome" | "nomeFantasia" | "email" | "telefone" | "cidade" | "estado"> } | Falha> {
  const d = cnpj.replace(/\D/g, "");
  const b = await conferirBloqueio("CADASTRO_PUBLICO_CNPJ", { ip });
  if (b.bloqueado) return { ok: false, status: 429, erro: `Muitas consultas em pouco tempo. Tente de novo em ${b.minutos} min.` };
  await registrarTentativa("CADASTRO_PUBLICO_CNPJ", { ip });
  if (errosDoCadastro({ cnpj: d }).cnpj) return { ok: false, status: 400, erro: "CNPJ inválido." };
  if (await empresaComCnpj(d)) return { ok: false, status: 409, erro: MSG_CNPJ_JA_CADASTRADO };
  const r = await consultar(d);
  if (!r.ok) return { ok: false, status: r.status, erro: r.erro };
  if (!situacaoAceita(r.dados.situacao)) return { ok: false, status: 409, erro: MSG_CNPJ_NAO_ATIVO };
  // Só o que a tela preenche: endereço e o resto a empresa completa depois, em Configurações
  const { nome, nomeFantasia, email, telefone, cidade, estado } = r.dados;
  return { ok: true, dados: { nome, nomeFantasia, email, telefone, cidade, estado } };
}

/* ───────────────────────── Pedido (passo 1) ───────────────────────── */

const hashDoToken = (token: string) => createHash("sha256").update(token).digest("base64url");
const linkDeConfirmacao = (token: string) => `${baseUrl().replace(/\/$/, "")}/teste-gratis/confirmar?token=${encodeURIComponent(token)}`;

/** O remetente do e-mail do Frivo; sem ele configurado, cai no e-mail da empresa do dono do Frivo. */
async function empresaDoRemetente(): Promise<string> {
  const dono = await prisma.usuario.findFirst({ where: { role: "SUPER_ADMIN", ativo: true }, orderBy: { criadoEm: "asc" }, select: { empresaId: true } });
  return dono?.empresaId ?? "";
}

/** `cupom`: muda os dias e o valor, então o e-mail cita o cupom no lugar dos números do plano. */
export function emailDeConfirmacao(nome: string, empresa: string, plano: { nome: string; diasTeste: number; valorCentavos: number }, link: string, cupom?: string | null) {
  const assunto = "Frivo: confirme o e-mail para começar o teste grátis";
  const teste = cupom
    ? `Teste grátis do plano ${escaparHtml(plano.nome)}, sem cartão, com o cupom ${escaparHtml(cupom)}.`
    : `Teste grátis do plano ${escaparHtml(plano.nome)} por ${plano.diasTeste} dias, sem cartão. Depois, ${reais(plano.valorCentavos)} por mês, só com a escolha da forma de pagamento.`;
  const html = [
    `<p>${escaparHtml(nome.split(" ")[0])}, falta confirmar o e-mail para criar o acesso da ${escaparHtml(empresa)} ao Frivo, o sistema de gestão para empresas de climatização.</p>`,
    `<p><a href="${escaparHtml(link)}">Confirmar e-mail e criar a senha</a></p>`,
    `<p>O link vale ${VALIDADE_LINK_HORAS} horas e serve uma vez.</p>`,
    `<p>${teste}</p>`,
    `<p>Quem não pediu este cadastro pode ignorar este e-mail: nada é criado sem a confirmação.</p>`,
  ].join("");
  return { assunto, html };
}

export function emailDeAcessoExistente(link: string) {
  const assunto = "Frivo: este e-mail já tem acesso";
  const html = [
    `<p>Alguém pediu um cadastro novo no Frivo com este e-mail, que já tem acesso.</p>`,
    `<p>Para entrar, use a tela de login. Sem a senha, peça um link novo em "Esqueci minha senha".</p>`,
    `<p><a href="${escaparHtml(link)}">Abrir o login do Frivo</a></p>`,
    `<p>Quem não pediu pode ignorar este e-mail: nada foi criado.</p>`,
  ].join("");
  return { assunto, html };
}

export type ResultadoPedido = { ok: true; email: string; linkDeTeste?: string } | Falha;

/**
 * O pedido do cadastro. Volta a mesma resposta para o robô descartado e para o e-mail que já é login (nada muda na
 * tela). `linkDeTeste`: só fora de produção e só quando o e-mail não saiu (QA local sem e-mail configurado).
 */
export async function pedirCadastro(corpo: unknown, ip: string | null, agora = new Date(), enviar: EnviarEmail = enviarEmailDoFrivo): Promise<ResultadoPedido> {
  const erros = errosDoCadastro(corpo);
  if (Object.keys(erros).length) return { ok: false, status: 400, erro: "Confira os campos marcados.", erros };
  const d = cadastroSchema.parse(corpo);

  // Robô: o campo escondido preenchido ou o formulário enviado rápido demais. A resposta é a de sempre
  const carimbo = conferirCarimbo(d.carimbo, agora);
  if (d.site?.trim() || carimbo === "rapido") return { ok: true, email: d.email };
  if (carimbo === "invalido" || carimbo === "vencido") return { ok: false, status: 400, erro: MSG_FORMULARIO_VENCIDO };

  const alvos = { ip, email: d.email, usuarioId: `cnpj:${d.cnpj}` };
  const b = await conferirBloqueio("CADASTRO_PUBLICO", alvos, agora);
  if (b.bloqueado) return { ok: false, status: 429, erro: `Muitos pedidos em pouco tempo. Tente de novo em ${b.minutos} min.` };
  await registrarTentativa("CADASTRO_PUBLICO", alvos, agora);
  const hoje = await prisma.cadastroPublico.count({ where: { criadoEm: { gt: new Date(agora.getTime() - 24 * 60 * 60_000) } } });
  if (hoje >= LIMITE_PEDIDOS_DIA) return { ok: false, status: 429, erro: MSG_LIMITE_DIA };

  const plano = (await planosDoCadastro()).find((p) => p.id === d.planoId);
  if (!plano) return { ok: false, status: 400, erro: "Confira os campos marcados.", erros: { planoId: "Escolha um dos planos." } };
  if (await empresaComCnpj(d.cnpj)) return { ok: false, status: 409, erro: MSG_CNPJ_JA_CADASTRADO, erros: { cnpj: MSG_CNPJ_JA_CADASTRADO } };

  const remetente = await empresaDoRemetente();
  if (await emailDeLoginEmUso(d.email)) {
    const m = emailDeAcessoExistente(`${baseUrl().replace(/\/$/, "")}/login`);
    await enviar(remetente, d.email, m.assunto, m.html).catch(() => null);
    return { ok: true, email: d.email };
  }

  // Um link valendo por vez para o mesmo CNPJ ou e-mail: o pedido novo vence os anteriores ainda não confirmados
  await prisma.cadastroPublico.updateMany({
    where: { confirmadoEm: null, expiraEm: { gt: agora }, OR: [{ cnpj: d.cnpj }, { email: d.email }] },
    data: { expiraEm: agora },
  });
  const token = randomBytes(32).toString("base64url");
  const pedido = await prisma.cadastroPublico.create({
    data: {
      cnpj: d.cnpj, razaoSocial: d.razaoSocial, nomeFantasia: d.nomeFantasia, emailEmpresa: d.emailEmpresa, telefone: d.telefone,
      nome: d.nome, email: d.email, planoId: plano.id, cupom: d.cupom, tokenHash: hashDoToken(token),
      expiraEm: new Date(agora.getTime() + VALIDADE_LINK_HORAS * 60 * 60_000), aceiteTermosEm: agora, criadoEm: agora,
    },
    select: { id: true },
  });
  const link = linkDeConfirmacao(token);
  const m = emailDeConfirmacao(d.nome, d.nomeFantasia || d.razaoSocial, plano, link, d.cupom);
  const r = await enviar(remetente, d.email, m.assunto, m.html).catch((e) => ({ ok: false, erro: String(e) }));
  if (r.ok) return { ok: true, email: d.email };
  if (process.env.NODE_ENV !== "production") return { ok: true, email: d.email, linkDeTeste: link };
  // Sem o e-mail o link não chega a ninguém: o pedido não vale, e a pessoa tenta de novo
  await prisma.cadastroPublico.update({ where: { id: pedido.id }, data: { expiraEm: agora } });
  return { ok: false, status: 503, erro: MSG_EMAIL_NAO_ENVIADO };
}

/* ───────────────────────── Confirmação (passo 2) ───────────────────────── */

type PedidoDoToken = { erro: string; status: 400 | 404 | 410 } | { pedido: NonNullable<Awaited<ReturnType<typeof prisma.cadastroPublico.findUnique>>> };

async function pedidoDoToken(token: unknown, agora: Date): Promise<PedidoDoToken> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return { erro: MSG_LINK_INVALIDO, status: 400 } as const;
  const p = await prisma.cadastroPublico.findUnique({ where: { tokenHash: hashDoToken(token) } });
  if (!p) return { erro: MSG_LINK_INVALIDO, status: 404 } as const;
  if (p.confirmadoEm) return { erro: MSG_LINK_USADO, status: 410 } as const;
  if (p.expiraEm <= agora) return { erro: MSG_LINK_VENCIDO, status: 410 } as const;
  return { pedido: p } as const;
}

export type InfoDoLink = { ok: true; nome: string; email: string; empresa: string; plano: string; diasTeste: number } | Falha;

/** O que a tela de confirmação mostra antes de pedir a senha. Link errado conta no limite do IP. */
export async function conferirLink(token: unknown, ip: string | null, agora = new Date()): Promise<InfoDoLink> {
  const b = await conferirBloqueio("CADASTRO_PUBLICO_CONFIRMAR", { ip }, agora);
  if (b.bloqueado) return { ok: false, status: 429, erro: `Muitas tentativas. Tente de novo em ${b.minutos} min.` };
  const r = await pedidoDoToken(token, agora);
  if ("erro" in r) {
    await registrarTentativa("CADASTRO_PUBLICO_CONFIRMAR", { ip }, agora);
    return { ok: false, status: r.status, erro: r.erro };
  }
  const p = r.pedido;
  const plano = await prisma.planoFrivo.findUnique({ where: { id: p.planoId }, select: { nome: true, diasTeste: true } });
  return { ok: true, nome: p.nome, email: p.email, empresa: p.nomeFantasia || p.razaoSocial, plano: plano?.nome ?? "", diasTeste: plano?.diasTeste ?? 0 };
}

export type ResultadoConfirmacao = { ok: true; email: string; destino: string } | Falha;

/**
 * Confirma o e-mail e cria tudo: a empresa (com os padrões e o 1º administrador com a senha escolhida), depois o teste
 * grátis do plano (com o cupom do link, se houver). O token é marcado como usado ANTES (dois cliques: um só cria); se a
 * empresa não nasce (CNPJ ou e-mail que ficaram em uso no meio do caminho), a marca volta e o motivo aparece.
 * Se o teste não puder começar (o plano saiu do ar, o cupom acabou), a empresa fica com a cobrança ligada, nunca com
 * uso livre: vê "Plano e faturamento" e escolhe o plano.
 */
export async function confirmarCadastro(corpo: { token?: unknown; senha?: unknown; confirmar?: unknown }, ip: string | null, agora = new Date()): Promise<ResultadoConfirmacao> {
  const senha = typeof corpo.senha === "string" ? corpo.senha : "";
  const problema = problemaSenha(senha);
  if (problema) return { ok: false, status: 400, erro: problema, erros: { senha: problema } };
  if (senha !== corpo.confirmar) return { ok: false, status: 400, erro: "A confirmação não confere com a senha.", erros: { confirmar: "A confirmação não confere com a senha." } };

  const info = await conferirLink(corpo.token, ip, agora);
  if (!info.ok) return info;
  const tokenHash = hashDoToken(corpo.token as string);
  const marcado = await prisma.cadastroPublico.updateMany({ where: { tokenHash, confirmadoEm: null, expiraEm: { gt: agora } }, data: { confirmadoEm: agora } });
  if (marcado.count !== 1) return { ok: false, status: 410, erro: MSG_LINK_USADO };
  const p = (await prisma.cadastroPublico.findUnique({ where: { tokenHash } }))!;

  const criada = await criarEmpresa({
    razaoSocial: p.razaoSocial, nomeFantasia: p.nomeFantasia, cnpj: p.cnpj, email: p.emailEmpresa, telefone: p.telefone,
    admin: { nome: p.nome, email: p.email, senha },
  }, { trocarSenha: false });
  if (!criada.ok) {
    await prisma.cadastroPublico.update({ where: { id: p.id }, data: { confirmadoEm: null } });
    const erro = criada.erro === MSG_CNPJ_EM_USO ? MSG_CNPJ_JA_CADASTRADO : criada.erro;
    return { ok: false, status: criada.status, erro };
  }
  await prisma.cadastroPublico.update({ where: { id: p.id }, data: { empresaId: criada.empresaId } });
  await Promise.all([
    iniciarTesteDoCadastro(criada.empresaId, p.planoId, p.cupom, p.nome, agora),
    enderecoPelaReceita(criada.empresaId, p.cnpj),
  ]);
  return { ok: true, email: p.email, destino: DESTINO_DEPOIS_DO_CADASTRO };
}

/** Quanto a confirmação espera a Receita: passou disso, a empresa entra e completa o endereço em Dados da empresa */
const ESPERA_RECEITA_MS = 4000;

/**
 * O endereço que a consulta do CNPJ já trouxe no cadastro entra na empresa: a primeira tela não pede de novo o que a
 * Receita sabe. Só preenche o que está vazio; sem resposta, a empresa entra igual (nunca impede a confirmação).
 */
async function enderecoPelaReceita(empresaId: string, cnpj: string) {
  try {
    let relogio: NodeJS.Timeout | undefined;
    const r = await Promise.race([consultarCnpj(cnpj), new Promise<null>((ok) => { relogio = setTimeout(() => ok(null), ESPERA_RECEITA_MS); })]);
    clearTimeout(relogio);
    if (!r?.ok) return;
    const { endereco, numero, complemento, bairro, cidade, estado, cep, cnae } = r.dados;
    if (!endereco || !cidade || !estado) return;
    const dados = await comCodigoIbge({ endereco, numero: numero || null, complemento: complemento || null, bairro: bairro || null, cidade, estado, cep: cep || null });
    await prisma.empresa.updateMany({ where: { id: empresaId, endereco: null, cidade: null }, data: { ...dados, ...(cnae && { cnaePrincipal: cnae }) } });
  } catch { /* a Receita fora do ar não segura quem confirmou o e-mail */ }
}

async function iniciarTesteDoCadastro(empresaId: string, planoId: string, cupom: string | null, autor: string, agora: Date) {
  const tentativas: (string | null)[] = cupom ? [cupom, null] : [null];
  for (const c of tentativas) {
    try {
      await comecarTeste(empresaId, planoId, agora, c ?? undefined, `${autor} (cadastro pelo site)`);
      return;
    } catch { /* cupom recusado ou plano fora do ar: tenta sem o cupom e, por fim, liga a cobrança */ }
  }
  if (await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { id: true } })) return;
  await prisma.assinaturaFrivo.create({ data: { empresaId, situacao: "ATIVA" } });
  await registrarEvento(prisma, empresaId, "ASSINATURA", "Cadastro pelo site sem teste grátis (o plano saiu do ar): a empresa escolhe o plano em Plano e faturamento.", autor);
}
