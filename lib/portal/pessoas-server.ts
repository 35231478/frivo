/**
 * Pessoas no portal (#607, item c; PC2-16 e PC2-17). Com a autogestão ligada pela empresa na ficha do cliente, o
 * Administrador do cliente convida, reenvia o convite, inativa e troca o local dos Usuários de local. Tudo aqui é do
 * cliente da sessão (empresa e cliente sempre no filtro) e só alcança contatos com papel "LOCAL": o Administrador
 * não mexe em si, nem em contato sem papel, nem em contato de outro cliente (404, como se não existisse).
 *
 * Regras que valem aqui como na ficha do cliente:
 *  - o limite de acessos (lib/portal/limite-acessos): convidar ou reativar ocupa vaga; inativar devolve a vaga;
 *  - o e-mail de acesso é único entre os contatos com portal de todas as empresas (lib/acesso/email-unico);
 *  - o convite é o mesmo da ficha: senha aleatória (nunca mostrada), troca obrigatória e o link de criar a senha.
 */
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import type { PortalSession } from "@/lib/auth-portal";
import { emailDePortalEmUso, MSG_EMAIL_PORTAL_EM_USO } from "@/lib/acesso/email-unico";
import { gerarSenhaProvisoria } from "@/lib/portal/gerar-senha";
import { enviarConvitePortal, VALIDADE_CONVITE_PORTAL_HORAS } from "@/lib/portal/recuperacao";
import { cabeMaisUm, locaisEscolhidos, msgLimiteAtingido, type SituacaoDoLimite } from "@/lib/portal/limite-acessos";
import { gravarLocais, limiteDoCliente, locaisDoCliente, ondeOcupaVaga } from "@/lib/portal/limite-acessos-server";
import { papelELocais, registrarNoAcesso } from "@/lib/portal/historico-acesso-server";
import type { AcaoDoAcesso } from "@/lib/portal/historico-acesso";

type Usuario = PortalSession["user"];

/** O que o Usuário de local convidado pelo portal recebe: ver e abrir chamados do local (nada do financeiro) */
export const PERMISSOES_DO_CONVIDADO = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true } as const;

export type SituacaoDaPessoa = "ATIVO" | "CONVITE" | "INATIVO" | "BLOQUEADO";
export const TEXTO_SITUACAO: Record<SituacaoDaPessoa, string> = {
  ATIVO: "Ativo",
  CONVITE: "Convite enviado",
  INATIVO: "Inativo",
  BLOQUEADO: "Bloqueado",
};

/** Bloqueado (#607, item e): a senha fica, a vaga fica livre (decisão de 18/12) e só a empresa desbloqueia */
export function situacaoDaPessoa(c: { senha: string | null; trocarSenha: boolean; acessoBloqueadoEm?: Date | null }): SituacaoDaPessoa {
  if (!c.senha) return "INATIVO";
  if (c.acessoBloqueadoEm) return "BLOQUEADO";
  return c.trocarSenha ? "CONVITE" : "ATIVO";
}
export const MSG_BLOQUEADO = "A empresa bloqueou este acesso. Só a empresa desbloqueia.";

export interface Pessoa {
  id: string;
  nome: string;
  email: string | null;
  whatsapp: string | null;
  situacao: SituacaoDaPessoa;
  ultimoAcesso: Date | null;
  locais: { id: string; nome: string; padrao: boolean }[];
}

export type Falha = { erro: string; status: number; campo?: string; limite?: number };
export const ehFalha = (r: unknown): r is Falha => !!r && typeof r === "object" && "erro" in r && "status" in r;

/** Só o Administrador do cliente, com a autogestão ligada pela empresa, vê e usa "Pessoas" */
export async function podeGerirPessoas(u: Pick<Usuario, "papel" | "empresaId" | "clienteId">): Promise<boolean> {
  if (u.papel !== "ADMINISTRADOR") return false;
  const c = await prisma.cliente.findFirst({ where: { id: u.clienteId, empresaId: u.empresaId }, select: { portalAutogestao: true } });
  return c?.portalAutogestao === true;
}

const SELECAO_PESSOA = {
  id: true, nome: true, email: true, whatsapp: true, senha: true, trocarSenha: true, acessoBloqueadoEm: true, ultimoAcesso: true,
  locaisPortal: { select: { unidadeId: true, padrao: true, unidade: { select: { nome: true } } }, orderBy: { criadoEm: "asc" as const } },
};

type Linha = { id: string; nome: string; email: string | null; whatsapp: string | null; senha: string | null; trocarSenha: boolean; acessoBloqueadoEm: Date | null; ultimoAcesso: Date | null; locaisPortal: { unidadeId: string; padrao: boolean; unidade: { nome: string } }[] };

function paraPessoa(c: Linha): Pessoa {
  return {
    id: c.id, nome: c.nome, email: c.email, whatsapp: c.whatsapp, situacao: situacaoDaPessoa(c), ultimoAcesso: c.ultimoAcesso,
    locais: c.locaisPortal.map((l) => ({ id: l.unidadeId, nome: l.unidade.nome, padrao: l.padrao })),
  };
}

/**
 * O acesso que conta no limite e não é Usuário de local: o Administrador e os contatos que a empresa liberou na ficha
 * (sem papel). O Administrador do cliente não os gerencia, mas os vê: é o que fecha a conta "4 de 6 acessos em uso".
 */
export interface OutroAcesso {
  id: string;
  nome: string;
  administrador: boolean;
  situacao: Exclude<SituacaoDaPessoa, "INATIVO" | "BLOQUEADO">;
}

/**
 * Os Usuários de local do cliente (o Administrador e os contatos sem papel ficam de fora: são da empresa) e, à parte,
 * os outros acessos que contam no limite. Contam os ativos e os convites enviados; o inativo (sem senha) não conta.
 */
export async function pessoasDoCliente(u: Usuario): Promise<{ pessoas: Pessoa[]; outros: OutroAcesso[]; locais: { id: string; nome: string }[]; limite: SituacaoDoLimite | null }> {
  const { empresaId, clienteId } = u;
  const [linhas, outros, locais, limite] = await Promise.all([
    prisma.contatoCliente.findMany({
      where: { empresaId, clienteId, ativo: true, papelPortal: "LOCAL" },
      select: SELECAO_PESSOA,
      orderBy: { nome: "asc" },
    }),
    // O mesmo critério do contador (ondeOcupaVaga: o bloqueado não conta), fora os Usuários de local
    prisma.contatoCliente.findMany({
      where: { ...ondeOcupaVaga(empresaId, clienteId), OR: [{ papelPortal: null }, { papelPortal: { not: "LOCAL" } }] },
      select: { id: true, nome: true, papelPortal: true, senha: true, trocarSenha: true, acessoBloqueadoEm: true },
      orderBy: { nome: "asc" },
    }),
    locaisDoCliente(empresaId, clienteId),
    limiteDoCliente(empresaId, clienteId),
  ]);
  return {
    pessoas: (linhas as Linha[]).map(paraPessoa),
    outros: outros
      .map((c) => ({ id: c.id, nome: c.nome, administrador: c.papelPortal === "ADMINISTRADOR", situacao: situacaoDaPessoa(c) as OutroAcesso["situacao"] }))
      .sort((a, b) => Number(b.administrador) - Number(a.administrador) || a.nome.localeCompare(b.nome)),
    locais, limite,
  };
}

/** O Usuário de local deste cliente (outro papel, outro cliente ou outra empresa = null, e a rota responde 404) */
async function pessoaDoCliente(u: Usuario, id: string) {
  return prisma.contatoCliente.findFirst({
    where: { id, empresaId: u.empresaId, clienteId: u.clienteId, ativo: true, papelPortal: "LOCAL" },
    select: { id: true, nome: true, email: true, senha: true, acessoBloqueadoEm: true },
  });
}

/** Os locais pedidos que são deste cliente e estão ativos (null = nenhum válido), com o padrão do chamado */
async function locaisValidos(u: Usuario, pedidos: string[], padrao?: string | null) {
  const doCliente = (await locaisDoCliente(u.empresaId, u.clienteId)).map((l) => l.id);
  return locaisEscolhidos(pedidos, doCliente, padrao);
}
const MSG_LOCAL = "Escolha ao menos um local deste cliente.";

async function semVaga(u: Usuario): Promise<Falha | null> {
  const s = await limiteDoCliente(u.empresaId, u.clienteId);
  // Quem convida pelo portal é o Administrador: o limite já vale (há alguém com papel)
  if (s && !cabeMaisUm({ ...s, valendo: true })) return { erro: msgLimiteAtingido(s.limite), status: 409, limite: s.limite };
  return null;
}

/** O histórico do acesso (#607, item e): o Administrador do cliente, pelo portal, fez isto nesta pessoa */
const registrar = (u: Usuario, contato: { id: string; nome: string }, acao: AcaoDoAcesso, detalhe?: string | null) =>
  registrarNoAcesso({ empresaId: u.empresaId, clienteId: u.clienteId, contato }, { contatoId: u.id, nome: u.name }, [{ acao, detalhe }]);

export interface Convite {
  pessoa: Pessoa;
  conviteEnviado: boolean;
  conviteErro: string | null;
  /** O link de criar a senha, para mandar também pelo WhatsApp (vale VALIDADE_CONVITE_PORTAL_HORAS) */
  link: string | null;
  validadeConviteHoras: number;
}

async function enviarConvite(u: Usuario, contatoId: string, baseUrl: string): Promise<Convite> {
  const c = await prisma.contatoCliente.findFirstOrThrow({ where: { id: contatoId, empresaId: u.empresaId }, select: SELECAO_PESSOA });
  const r = c.email && c.senha
    ? await enviarConvitePortal({ id: c.id, nome: c.nome, email: c.email, senha: c.senha, empresaId: u.empresaId }, baseUrl)
    : { ok: false, erro: "Contato sem e-mail.", link: undefined };
  return {
    pessoa: paraPessoa(c as Linha),
    conviteEnviado: r.ok,
    conviteErro: r.ok ? null : (r.erro ?? null),
    link: r.link ?? null,
    validadeConviteHoras: VALIDADE_CONVITE_PORTAL_HORAS,
  };
}

/**
 * Convida um Usuário de local. Com um contato do cliente no mesmo e-mail e sem acesso, usa esse contato (não duplica
 * o cadastro); com acesso, é recusado (o e-mail já é de alguém do portal).
 */
export async function convidarPessoa(
  u: Usuario,
  d: { nome: string; email: string; whatsapp?: string | null; locais: string[]; localPadrao?: string | null },
  baseUrl: string,
): Promise<Convite | Falha> {
  const { empresaId, clienteId } = u;
  const escolha = await locaisValidos(u, d.locais, d.localPadrao);
  if (!escolha) return { erro: MSG_LOCAL, status: 400, campo: "locais" };
  const existente = await prisma.contatoCliente.findFirst({
    where: { empresaId, clienteId, ativo: true, email: { equals: d.email.trim(), mode: "insensitive" } },
    select: { id: true, senha: true, papelPortal: true },
  });
  if (existente?.senha) return { erro: "Esta pessoa já tem acesso ao portal.", status: 409, campo: "email" };
  if (existente?.papelPortal === "ADMINISTRADOR") return { erro: "Este contato é o Administrador do cliente.", status: 409, campo: "email" };
  if (await emailDePortalEmUso(d.email, existente?.id)) return { erro: MSG_EMAIL_PORTAL_EM_USO, status: 409, campo: "email" };
  const cheio = await semVaga(u);
  if (cheio) return cheio;

  const senha = await bcrypt.hash(gerarSenhaProvisoria(), 12);
  const acesso = {
    senha, trocarSenha: true, senhaProvisoria: null, papelPortal: "LOCAL",
    permissoes: { ...PERMISSOES_DO_CONVIDADO }, acessoConcedidoEm: new Date(), convidadoPorContatoId: u.id,
  };
  const contatoId = await prisma.$transaction(async (tx) => {
    const c = existente
      ? await tx.contatoCliente.update({ where: { id: existente.id }, data: { ...acesso, nome: d.nome, ...(d.whatsapp ? { whatsapp: d.whatsapp } : {}) }, select: { id: true } })
      : await tx.contatoCliente.create({
        data: { ...acesso, empresaId, clienteId, nome: d.nome, email: d.email.trim(), whatsapp: d.whatsapp || null },
        select: { id: true },
      });
    await gravarLocais(tx, empresaId, c.id, escolha.locais, escolha.padrao);
    return c.id;
  });
  await registrar(u, { id: contatoId, nome: d.nome }, "CONVIDOU", await papelELocais(empresaId, contatoId));
  return enviarConvite(u, contatoId, baseUrl);
}

/**
 * Reenvia o convite. Com o convite pendente, gera um link novo (o anterior deixa de valer). Inativo: reativa, se houver
 * vaga. Quem já criou a senha não recebe convite (usa "Esqueci minha senha" na entrada do portal).
 */
export async function reenviarConvite(u: Usuario, id: string, baseUrl: string): Promise<Convite | Falha> {
  const p = await pessoaDoCliente(u, id);
  if (!p) return { erro: "Pessoa não encontrada. Atualize a página.", status: 404 };
  if (p.acessoBloqueadoEm && p.senha) return { erro: MSG_BLOQUEADO, status: 409 };
  if (!p.email) return { erro: "Esta pessoa está sem e-mail. Peça à empresa para completar o cadastro.", status: 400 };
  const atual = await prisma.contatoCliente.findUniqueOrThrow({ where: { id: p.id }, select: { senha: true, trocarSenha: true } });
  const situacao = situacaoDaPessoa(atual);
  if (situacao === "ATIVO") return { erro: "Esta pessoa já criou a senha. Para entrar de novo, ela usa \"Esqueci minha senha\" na entrada do portal.", status: 409 };
  if (situacao === "INATIVO") {
    if (await emailDePortalEmUso(p.email, p.id)) return { erro: MSG_EMAIL_PORTAL_EM_USO, status: 409 };
    const cheio = await semVaga(u);
    if (cheio) return cheio;
  }
  await prisma.contatoCliente.update({
    where: { id: p.id },
    data: { senha: await bcrypt.hash(gerarSenhaProvisoria(), 12), trocarSenha: true, senhaProvisoria: null },
  });
  await registrar(u, p, situacao === "INATIVO" ? "REATIVOU" : "REENVIOU_CONVITE", situacao === "INATIVO" ? await papelELocais(u.empresaId, p.id) : p.email);
  return enviarConvite(u, p.id, baseUrl);
}

/** Inativa: o acesso sai (a sessão cai na leitura seguinte) e a vaga volta. O papel e o local ficam, para reativar */
export async function inativarPessoa(u: Usuario, id: string): Promise<{ pessoa: Pessoa } | Falha> {
  const p = await pessoaDoCliente(u, id);
  if (!p) return { erro: "Pessoa não encontrada. Atualize a página.", status: 404 };
  // Inativar apagaria o bloqueio: o Administrador do cliente não desfaz o que a empresa bloqueou
  if (p.acessoBloqueadoEm && p.senha) return { erro: MSG_BLOQUEADO, status: 409 };
  const c = await prisma.contatoCliente.update({
    where: { id: p.id },
    data: { senha: null, senhaProvisoria: null, trocarSenha: false },
    select: SELECAO_PESSOA,
  });
  if (p.senha) await registrar(u, p, "INATIVOU");
  return { pessoa: paraPessoa(c as Linha) };
}

/** Troca os locais da pessoa (um ou mais; o padrão é o local que já vem marcado ao abrir um chamado) */
export async function trocarLocaisDaPessoa(u: Usuario, id: string, locais: string[], localPadrao?: string | null): Promise<{ pessoa: Pessoa } | Falha> {
  const p = await pessoaDoCliente(u, id);
  if (!p) return { erro: "Pessoa não encontrada. Atualize a página.", status: 404 };
  if (p.acessoBloqueadoEm && p.senha) return { erro: MSG_BLOQUEADO, status: 409 };
  const escolha = await locaisValidos(u, locais, localPadrao);
  if (!escolha) return { erro: MSG_LOCAL, status: 400, campo: "locais" };
  const antes = await papelELocais(u.empresaId, p.id);
  await prisma.$transaction((tx) => gravarLocais(tx, u.empresaId, p.id, escolha.locais, escolha.padrao));
  const agora = await papelELocais(u.empresaId, p.id);
  if (agora !== antes) await registrar(u, p, "TROCOU_LOCAIS", agora);
  const c = await prisma.contatoCliente.findUniqueOrThrow({ where: { id: p.id }, select: SELECAO_PESSOA });
  return { pessoa: paraPessoa(c as Linha) };
}
