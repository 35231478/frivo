/**
 * Acesso e contador, PR 4: o servidor do convite do contador (Configurações › Contador). A regra pura está em
 * lib/contador/acessos.ts; o convite em si é o de sempre (lib/acesso/convite-acesso): link de uso único, 72 h, só o hash
 * no banco, um link valendo por vez.
 *
 * Multiempresa: tudo filtra por `empresaId` (a do usuário da sessão). O e-mail de login é único no Frivo inteiro
 * (lib/acesso/email-unico): o mesmo contador em duas empresas clientes precisa, por enquanto, de um e-mail em cada.
 *
 * O limite (LIMITE_CONTADORES) é conferido dentro de uma transação com trava por empresa (pg_advisory_xact_lock): dois
 * convites ao mesmo tempo não passam juntos do limite.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CORES_PERFIL, PRESETS, type Permissoes } from "@/lib/permissoes";
import { senhaInicialAleatoria } from "@/lib/usuarios/convite";
import {
  SELECT_LOGIN_CONVITE, convidarLogin, criarConvite, encerrarConvitesAbertos, estadoDoConvite, type ResultadoConvite,
} from "@/lib/acesso/convite-acesso";
import { podeReceberLink } from "@/lib/acesso/convite-estado";
import { filtroEmailEmUso, normalizarEmailLogin } from "@/lib/acesso/email-unico";
import {
  LIMITE_CONTADORES, MSG_CONTADOR_DE_OUTRA_EMPRESA, MSG_JA_E_CONTADOR, MSG_LIMITE_CONTADORES, MSG_LOGIN_DE_OUTRO_PERFIL, MSG_NAO_E_CONTADOR,
  PERFIL_CONTADOR_PADRAO, situacaoDoContador, situacaoDoLimite, type SituacaoContador, type SituacaoDoLimite,
} from "@/lib/contador/acessos";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

type Db = Prisma.TransactionClient | typeof prisma;
type Falha = { ok: false; status: number; erro: string; campo?: "email" | "nome" };

/** O login que é contador desta empresa: ativo ou não, com um perfil do tipo Contador */
const ondeContador = (empresaId: string): Prisma.UsuarioWhereInput => ({ empresaId, perfilAcesso: { tipo: "CONTADOR" } });

/** Quantos contadores ocupam vaga (login ativo com perfil do tipo Contador), fora o informado */
export function contadoresComVaga(empresaId: string, db: Db = prisma, exceto?: string) {
  return db.usuario.count({ where: { ...ondeContador(empresaId), ativo: true, ...(exceto && { id: { not: exceto } }) } });
}

/** Trava por empresa até o fim da transação: a contagem e a gravação do limite não correm junto com outra */
export async function travarVagasDeContador(tx: Prisma.TransactionClient, empresaId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contador-vagas:${empresaId}`}))`;
}

/** Há vaga para mais um contador (ou para este, se `exceto` já for um deles)? */
export async function haVagaDeContador(empresaId: string, db: Db = prisma, exceto?: string) {
  return (await contadoresComVaga(empresaId, db, exceto)) < LIMITE_CONTADORES;
}

export async function limiteDeContadores(empresaId: string): Promise<SituacaoDoLimite> {
  return situacaoDoLimite(await contadoresComVaga(empresaId));
}

/**
 * O perfil do contador da empresa: o primeiro perfil ATIVO do tipo Contador; sem nenhum, nasce o "Contador" com o perfil
 * pronto (PRESETS.CONTADOR). Só leitura (`criar: false`) devolve null quando não há.
 */
export async function perfilDoContador(empresaId: string, db: Db, o: { criar: boolean }) {
  const existente = await db.perfilAcesso.findFirst({
    where: { empresaId, tipo: "CONTADOR", ativo: true },
    orderBy: { criadoEm: "asc" },
    select: { id: true, nome: true, permissoes: true, exigirDoisFatores: true },
  });
  if (existente || !o.criar) return existente;
  return db.perfilAcesso.create({
    data: {
      empresaId, nome: PERFIL_CONTADOR_PADRAO.nome, descricao: PERFIL_CONTADOR_PADRAO.descricao, tipo: "CONTADOR",
      cor: CORES_PERFIL.CONTADOR, padraoSistema: false, ativo: true, permissoes: PRESETS.CONTADOR as unknown as Prisma.InputJsonValue,
      exigirDoisFatores: PERFIL_CONTADOR_PADRAO.exigirDoisFatores,
    },
    select: { id: true, nome: true, permissoes: true, exigirDoisFatores: true },
  });
}

export interface ContadorTela {
  id: string;
  nome: string;
  email: string;
  situacao: SituacaoContador;
  /** O convite mais recente (o que vale ou o que venceu): quando, por quem, até quando */
  convite: { enviadoEm: string; enviadoPor: string | null; expiraEm: string; emailEnviado: boolean } | null;
  podeConvidar: boolean;
  ultimoAcesso: string | null;
}

async function paraTela(u: { id: string; nome: string; email: string; ativo: boolean; ultimoAcesso: Date | null }): Promise<ContadorTela> {
  const acesso = await estadoDoConvite(u);
  return {
    id: u.id, nome: u.nome, email: u.email, situacao: situacaoDoContador(acesso), convite: acesso.convite,
    podeConvidar: acesso.podeConvidar, ultimoAcesso: u.ultimoAcesso?.toISOString() ?? null,
  };
}

/** Os contadores com acesso (ativos e pendentes), por nome. O revogado sai da lista (segue em Usuários, inativo) */
export async function listarContadores(empresaId: string): Promise<ContadorTela[]> {
  const us = await prisma.usuario.findMany({
    where: { ...ondeContador(empresaId), ativo: true },
    select: { id: true, nome: true, email: true, ativo: true, ultimoAcesso: true },
    orderBy: { nome: "asc" },
  });
  return Promise.all(us.map(paraTela));
}

export async function contadorDaTela(empresaId: string, id: string) {
  const u = await prisma.usuario.findFirst({ where: { id, ...ondeContador(empresaId) }, select: { id: true, nome: true, email: true, ativo: true, ultimoAcesso: true } });
  return u ? paraTela(u) : null;
}

export interface Ator { id: string; empresaId: string; role: string; permissoes: Permissoes }
type ExcedeFn = (ator: Ator, perfilPermissoes: unknown) => boolean;

export type ResultadoConviteContador =
  | ({ ok: true; contador: ContadorTela; reativado: boolean } & Partial<ResultadoConvite>)
  | Falha;

/**
 * Convidar um contador: nome e e-mail. Cria o login (perfil do tipo Contador, senha aleatória) e manda o convite. O
 * e-mail de um contador REVOGADO desta empresa volta a ter acesso: com convite, se a pessoa nunca criou a senha; senão
 * o login só é reativado (ela entra com a senha dela, ou pelo "Esqueci minha senha").
 */
export async function convidarContador(p: {
  ator: Ator; nome: string; email: string; baseUrl: string; excede: ExcedeFn;
}): Promise<ResultadoConviteContador> {
  const { ator } = p;
  const email = normalizarEmailLogin(p.email);
  const nome = p.nome.trim();
  if (!email) return { ok: false, status: 400, erro: "Informe o e-mail do contador.", campo: "email" };
  if (nome.length < 2) return { ok: false, status: 400, erro: "Informe o nome do contador.", campo: "nome" };

  const outro = await prisma.usuario.findFirst({
    where: filtroEmailEmUso(email),
    select: { ...SELECT_LOGIN_CONVITE, perfilAcesso: { select: { tipo: true, permissoes: true } } },
  });
  if (outro && outro.empresaId !== ator.empresaId) return { ok: false, status: 409, erro: MSG_CONTADOR_DE_OUTRA_EMPRESA, campo: "email" };
  if (outro && outro.perfilAcesso?.tipo !== "CONTADOR") return { ok: false, status: 409, erro: MSG_LOGIN_DE_OUTRO_PERFIL, campo: "email" };
  if (outro?.ativo) return { ok: false, status: 409, erro: MSG_JA_E_CONTADOR, campo: "email" };

  // Quem convida precisa ter os acessos do perfil que está dando (a mesma trava de Configurações › Usuários)
  // O revogado volta com o perfil dele, que pode não ser o que um convite novo recebe (empresa com dois perfis Contador)
  const perfilAtual = outro?.perfilAcesso ?? await perfilDoContador(ator.empresaId, prisma, { criar: false });
  if (p.excede(ator, perfilAtual?.permissoes ?? PRESETS.CONTADOR))
    return { ok: false, status: 403, erro: MSG_CONTADOR_ALEM_DO_ATOR };

  // O revogado desta empresa: volta pela vaga (e pelo convite, se nunca criou a senha)
  if (outro) {
    const convites = await prisma.conviteAcesso.findMany({ where: { usuarioId: outro.id }, select: { encerradoMotivo: true } });
    const reativou = await prisma.$transaction(async (tx) => {
      await travarVagasDeContador(tx, ator.empresaId);
      if (!(await haVagaDeContador(ator.empresaId, tx))) return false;
      await tx.usuario.update({ where: { id: outro.id }, data: { ativo: true } });
      return true;
    });
    if (!reativou) return { ok: false, status: 409, erro: MSG_LIMITE_CONTADORES };
    await registrarTrilha({ empresaId: ator.empresaId, usuarioId: ator.id, grupo: "ACESSO", acao: "Liberou o acesso do contador", nome: outro.nome, mudancas: ["Situação: Inativo → Ativo"] });
    if (!podeReceberLink(outro, convites)) return { ok: true, contador: (await contadorDaTela(ator.empresaId, outro.id))!, reativado: true };
    const r = await criarConvite({ usuario: outro, enviadoPorId: ator.id, baseUrl: p.baseUrl, porEmail: true });
    // O login já voltou (e já ocupa a vaga): o convite que falhou (limite de envios) se reenvia pela lista, como no
    // contador novo. Antes a tela dizia "erro" com o contador já reativado.
    if (!r.ok) return { ok: true, contador: (await contadorDaTela(ator.empresaId, outro.id))!, reativado: true };
    const { ok: _ok, ...convite } = r;
    return { ok: true, contador: (await contadorDaTela(ator.empresaId, outro.id))!, reativado: true, ...convite };
  }

  let criado;
  try {
    criado = await prisma.$transaction(async (tx) => {
      await travarVagasDeContador(tx, ator.empresaId);
      if (!(await haVagaDeContador(ator.empresaId, tx))) return null;
      const perfil = await perfilDoContador(ator.empresaId, tx, { criar: true });
      return tx.usuario.create({
        data: { empresaId: ator.empresaId, nome, email, perfilAcessoId: perfil!.id, role: "OPERADOR", ativo: true, senha: await senhaInicialAleatoria() },
        select: { id: true, nome: true, email: true, empresaId: true },
      });
    });
  } catch (e) {
    // Dois convites do mesmo e-mail ao mesmo tempo (duplo clique): o segundo bate no e-mail único da empresa. Era 500
    if ((e as { code?: string })?.code === "P2002") return { ok: false, status: 409, erro: MSG_JA_E_CONTADOR, campo: "email" };
    throw e;
  }
  if (!criado) return { ok: false, status: 409, erro: MSG_LIMITE_CONTADORES };
  await registrarTrilha({ empresaId: ator.empresaId, usuarioId: ator.id, grupo: "ACESSO", acao: "Liberou o acesso do contador", nome, mudancas: [`E-mail de login: ${email}`] });
  const r = await criarConvite({ usuario: criado, enviadoPorId: ator.id, baseUrl: p.baseUrl, porEmail: true });
  const contador = (await contadorDaTela(ator.empresaId, criado.id))!;
  if (!r.ok) return { ok: true, contador, reativado: false };
  const { ok: _ok, ...convite } = r;
  return { ok: true, contador, reativado: false, ...convite };
}

async function loginDoContador(empresaId: string, id: string) {
  return prisma.usuario.findFirst({ where: { id, ...ondeContador(empresaId) }, select: { ...SELECT_LOGIN_CONVITE, perfilAcesso: { select: { permissoes: true } } } });
}

export const MSG_CONTADOR_ALEM_DO_ATOR =
  "O perfil Contador tem acessos além dos do usuário atual; só um administrador pode convidar o contador.";

/**
 * Reenviar o convite (encerra o anterior): só para quem ainda não criou a senha. A mesma trava do convidar: o convite
 * novo (e o link, no canal "link") dá a senha do contador, então quem não tem os acessos do perfil Contador não reenvia.
 */
export async function reenviarConviteContador(p: { ator: Ator; id: string; baseUrl: string; porEmail: boolean; excede: ExcedeFn }) {
  const login = await loginDoContador(p.ator.empresaId, p.id);
  if (!login) return { ok: false as const, status: 404, erro: MSG_NAO_E_CONTADOR };
  if (!login.ativo) return { ok: false as const, status: 409, erro: "Este contador foi revogado. Para dar acesso de novo, convide pelo e-mail dele." };
  if (p.excede(p.ator, login.perfilAcesso?.permissoes ?? PRESETS.CONTADOR)) return { ok: false as const, status: 403, erro: MSG_CONTADOR_ALEM_DO_ATOR };
  const r = await convidarLogin(login, { enviadoPorId: p.ator.id, baseUrl: p.baseUrl, porEmail: p.porEmail });
  if (!r.ok) return r;
  const { ok: _ok, ...convite } = r;
  return { ok: true as const, contador: (await contadorDaTela(p.ator.empresaId, login.id))!, ...convite };
}

/**
 * Revogar: o login fica INATIVO e o convite que ainda valia para de valer. A sessão aberta cai na requisição seguinte
 * (lib/sessao-ativa › motivoDoEncerramento: login inativo). Nada é apagado: o histórico e o login ficam (Usuários).
 */
export async function revogarContador(p: { ator: Ator; id: string }) {
  const login = await loginDoContador(p.ator.empresaId, p.id);
  if (!login) return { ok: false as const, status: 404, erro: MSG_NAO_E_CONTADOR };
  if (!login.ativo) return { ok: false as const, status: 409, erro: "O acesso deste contador já foi revogado. Atualize a página." };
  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({ where: { id: login.id }, data: { ativo: false } });
    await encerrarConvitesAbertos(login.id, "BLOQUEADO", tx as typeof prisma);
    await registrarTrilha({ empresaId: p.ator.empresaId, usuarioId: p.ator.id, grupo: "ACESSO", acao: "Revogou o acesso do contador", nome: login.nome, mudancas: ["Situação: Ativo → Inativo"] }, tx);
  });
  return { ok: true as const, id: login.id };
}
