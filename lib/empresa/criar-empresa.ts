/**
 * "Nova empresa" (área do super admin): cria, numa transação só, tudo o que uma empresa precisa
 * para começar — a empresa, a configuração padrão, os 6 perfis de acesso, os 6 tipos de OS de
 * climatização, o modelo de etapas de obra de exemplo e o PRIMEIRO ADMINISTRADOR (senha inicial definida pelo super admin, marcada para
 * troca: no 1º login o sistema só abre a tela de troca). Ou tudo, ou nada.
 *
 * Também serve para COMPLETAR o que falta numa empresa (`completarPadroesDaEmpresa`): perfis e tipos
 * de OS que já existem (mesmo nome) não são tocados; só entram os que faltam.
 */
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cancelarEmAndamento } from "@/lib/encerramento/servidor";
import { EM_ANDAMENTO } from "@/lib/encerramento/regras";
import { cnpjValido, digitos } from "@/lib/documento";
import { problemaSenha } from "@/lib/acesso/senha";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO } from "@/lib/acesso/email-unico";
import { LIMITE_DESCONTO_VENDAS, perfisPadrao, TIPOS_OS_PADRAO, faltando } from "@/lib/empresa/padroes";
import { materiaisAoConcluirPadrao } from "@/lib/tecnico/materiais-concluir";
import { detalheNovaSenhaAdmin, diferencasEmpresa, TIPOS_EVENTO_EMPRESA, type DadosEmpresa, type TipoEventoEmpresa } from "@/lib/empresa/eventos";
import { gerarSenhaProvisoria } from "@/lib/portal/gerar-senha";
import { limparTentativas } from "@/lib/acesso/limite";
import { CONFIG_RELATORIO_EMPRESA_NOVA } from "@/lib/relatorio-os/config";
import { criarModeloPadrao } from "@/lib/projetos/servidor";

type Db = Prisma.TransactionClient | typeof prisma;

// A regra do formulário mora em ./nova-empresa-regras (pura: o navegador usa a mesma)
export { novaEmpresaSchema, type NovaEmpresa } from "@/lib/empresa/nova-empresa-regras";
import { novaEmpresaSchema, type NovaEmpresa } from "@/lib/empresa/nova-empresa-regras";
import { criarPlanoPadrao } from "@/lib/financeiro/plano-categorias-server";
import { criarFinanceiroPadrao } from "@/lib/empresa/padroes-financeiros";
import { criarFormulariosPadrao } from "@/lib/empresa/padroes-formularios";
import { criarChecklistsPadrao } from "@/lib/empresa/padroes-checklist";
import { TIPOS_OS_EMPRESA_NOVA } from "@/lib/empresa/tipos-os-empresa-nova";

/** CNPJ gravado como no restante do sistema: 00.000.000/0000-00 */
export const formatarCnpj = (s: string) => digitos(s).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

export const MSG_CNPJ_EM_USO = "Já existe uma empresa com este CNPJ.";

/** Outra empresa já tem este CNPJ (com ou sem máscara)? `exceto` = a própria, na edição. */
async function cnpjDeOutraEmpresa(cnpj: string, exceto?: string) {
  return !!(await prisma.empresa.findFirst({
    where: { OR: [{ cnpj: formatarCnpj(cnpj) }, { cnpj: digitos(cnpj) }], ...(exceto ? { id: { not: exceto } } : {}) },
    select: { id: true },
  }));
}

/**
 * Perfis e tipos de OS padrão que faltam na empresa (mesmo nome = já existe e fica como está).
 * Devolve quantos de cada entraram. `empresaNova`: só na criação da empresa o perfil Vendas nasce com limite de desconto.
 */
export async function completarPadroesDaEmpresa(db: Db, empresaId: string, o: { perfis?: boolean; tiposOs?: boolean; empresaNova?: boolean } = { perfis: true, tiposOs: true }) {
  let perfis = 0, tiposOs = 0;
  if (o.perfis) {
    const existentes = await db.perfilAcesso.findMany({ where: { empresaId }, select: { nome: true } });
    for (const p of faltando(perfisPadrao(), existentes)) {
      await db.perfilAcesso.create({ data: { empresaId, nome: p.nome, descricao: p.descricao, tipo: p.tipo, cor: p.cor, padraoSistema: true, ativo: true, permissoes: p.permissoes as Prisma.InputJsonValue, ...(o.empresaNova && p.nome === "Vendas" && { limiteDesconto: LIMITE_DESCONTO_VENDAS }) } });
      perfis++;
    }
  }
  if (o.tiposOs) {
    const existentes = await db.tipoOs.findMany({ where: { empresaId }, select: { nome: true } });
    // Higienização: só na empresa que está nascendo; a que já existe fica como está
    for (const t of faltando(o.empresaNova ? TIPOS_OS_EMPRESA_NOVA : TIPOS_OS_PADRAO, existentes)) {
      // A17: o passo Materiais do Concluir nasce no padrão de fábrica (os tipos padrão têm a aba Materiais: Obrigatório)
      await db.tipoOs.create({ data: { empresaId, nome: t.nome, descricao: t.descricao, cor: t.cor, exigeEquipamento: t.exigeEquipamento, pedirOrcamento: t.pedirOrcamento, avisarNaoAtendidos: t.avisarNaoAtendidos, materiaisAoConcluir: materiaisAoConcluirPadrao(true) } });
      tiposOs++;
    }
  }
  return { perfis, tiposOs };
}

export type ResultadoNovaEmpresa =
  | { ok: true; empresaId: string; adminEmail: string; perfis: number; tiposOs: number }
  | { ok: false; status: number; erro: string };

export async function criarEmpresa(d: NovaEmpresa): Promise<ResultadoNovaEmpresa> {
  const cnpj = formatarCnpj(d.cnpj);
  // O login procura o e-mail em todas as empresas: o do 1º administrador não pode existir em nenhuma
  const [cnpjEmUso, emailEmUso] = await Promise.all([cnpjDeOutraEmpresa(d.cnpj), emailDeLoginEmUso(d.admin.email)]);
  if (cnpjEmUso) return { ok: false, status: 409, erro: MSG_CNPJ_EM_USO };
  if (emailEmUso) return { ok: false, status: 409, erro: MSG_EMAIL_LOGIN_EM_USO };

  const senha = await bcrypt.hash(d.admin.senha, 12);
  try {
    return await prisma.$transaction(async (tx) => {
      const empresa = await tx.empresa.create({
        data: { nome: d.razaoSocial, nomeFantasia: d.nomeFantasia || null, cnpj, email: d.email, telefone: d.telefone || null },
        select: { id: true },
      });
      // O relatório da OS já nasce com os horários de cada visita (só na empresa nova; as que existem não mudam)
      await tx.configuracao.create({ data: { empresaId: empresa.id, relatorioOsConfig: { tempos: { ...CONFIG_RELATORIO_EMPRESA_NOVA.tempos } } } });
      const { perfis, tiposOs } = await completarPadroesDaEmpresa(tx, empresa.id, { perfis: true, tiposOs: true, empresaNova: true });
      // Projetos (O-1): o modelo de etapas de exemplo (fornecer e instalar climatização). Só na empresa NOVA: as que já
      // existem não ganham nada, e "completar padrões" não o cria.
      await criarModeloPadrao(tx, empresa.id);
      // Plano de categorias (Contas a receber, PR 2): a empresa nova nasce com o plano padrão (grupos numerados de
      // receita e de despesa). As que já existem recebem pelo botão "Criar o plano padrão".
      await criarPlanoPadrao(tx, empresa.id);
      // A conta "Caixa" e a categoria de cada operação: a primeira baixa e o primeiro DRE saem sem configurar nada
      await criarFinanceiroPadrao(tx, empresa.id);
      // Os formulários de split da biblioteca de climatização, já como cópias da empresa
      await criarFormulariosPadrao(tx, empresa.id);
      // Os tipos de equipamento de fábrica, cada um com o checklist da preventiva
      await criarChecklistsPadrao(tx, empresa.id);
      const perfilAdmin = await tx.perfilAcesso.findFirst({ where: { empresaId: empresa.id, tipo: "ADMINISTRADOR" }, select: { id: true } });
      await tx.usuario.create({
        // trocarSenha: a senha inicial é do super admin; no 1º login o sistema só abre a tela de troca
        data: { empresaId: empresa.id, nome: d.admin.nome, email: d.admin.email, senha, trocarSenha: true, role: "ADMIN", ativo: true, perfilAcessoId: perfilAdmin?.id ?? null },
      });
      return { ok: true as const, empresaId: empresa.id, adminEmail: d.admin.email, perfis, tiposOs };
    });
  } catch (e) {
    // Corrida com outro cadastro igual (CNPJ único no banco)
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, status: 409, erro: MSG_CNPJ_EM_USO };
    throw e;
  }
}

/** A lista da área do super admin: só o mínimo de cada empresa (nada de dentro dela). */
export async function listarEmpresas() {
  const empresas = await prisma.empresa.findMany({
    orderBy: { criadoEm: "desc" },
    select: { id: true, nome: true, nomeFantasia: true, cnpj: true, ativo: true, criadoEm: true, _count: { select: { usuarios: true } }, encerramentos: { where: { situacao: EM_ANDAMENTO }, select: { reativarAte: true }, take: 1 } },
  });
  return empresas.map((e) => ({ id: e.id, nome: e.nome, nomeFantasia: e.nomeFantasia, cnpj: e.cnpj, ativo: e.ativo, criadoEm: e.criadoEm.toISOString(), usuarios: e._count.usuarios, encerraEm: e.encerramentos[0]?.reativarAte.toISOString() ?? null }));
}

export const MSG_NAO_INATIVA_PROPRIA = "A empresa do administrador do Frivo não pode ser inativada por aqui.";

/**
 * Inativar / reativar uma empresa (área do dono do Frivo). Inativa: ninguém dela entra, e as sessões abertas caem na
 * próxima requisição (lib/sessao-ativa confere `empresa.ativo`). Nada é apagado: reativar devolve tudo como estava.
 */
export async function alterarSituacaoEmpresa(p: { id: string; ativo: boolean; empresaDoDono: string; autorId?: string | null }):
  Promise<{ ok: true; ativo: boolean } | { ok: false; status: number; erro: string }> {
  if (!p.ativo && p.id === p.empresaDoDono) return { ok: false, status: 409, erro: MSG_NAO_INATIVA_PROPRIA };
  const achou = await prisma.$transaction(async (tx) => {
    const r = await tx.empresa.updateMany({ where: { id: p.id }, data: { ativo: p.ativo } });
    if (!r.count) return false;
    await registrarEvento(tx, { empresaId: p.id, usuarioId: p.autorId, tipo: p.ativo ? "REATIVADA" : "INATIVADA" });
    // Reativar por aqui também encerra o pedido de encerramento da conta, mesmo depois do prazo (lib/encerramento)
    if (p.ativo) await cancelarEmAndamento(tx, { empresaId: p.id, porId: null, porNome: "Frivo" });
    return true;
  });
  if (!achou) return { ok: false, status: 404, erro: "Empresa não encontrada. Atualize a página." };
  return { ok: true, ativo: p.ativo };
}

/* ───────────────────────── A trilha da empresa (empresa_eventos) ───────────────────────── */

async function registrarEvento(db: Db, e: { empresaId: string; usuarioId?: string | null; tipo: TipoEventoEmpresa; detalhe?: string | null }) {
  await db.empresaEvento.create({ data: { empresaId: e.empresaId, usuarioId: e.usuarioId ?? null, tipo: e.tipo, detalhe: e.detalhe ?? null } });
}

const MSG_EMPRESA_NAO_ENCONTRADA = "Empresa não encontrada. Atualize a página.";
type Falha = { ok: false; status: number; erro: string };

/* ───────────────────────── Nova senha provisória do 1º administrador ───────────────────────── */

export const MSG_SEM_ADMIN = "A empresa não tem administrador ativo.";

/** O "1º administrador" da empresa: o ADMIN ativo mais antigo (desempate pelo id, para a resposta ser sempre a mesma). */
export function primeiroAdministrador(db: Db, empresaId: string) {
  return db.usuario.findFirst({
    where: { empresaId, role: "ADMIN", ativo: true },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, nome: true, email: true },
  });
}

/**
 * Nova senha provisória do 1º administrador (área do dono do Frivo): o sistema GERA a senha (ninguém digita a de
 * ninguém), grava só o hash, marca a troca obrigatória no próximo acesso e devolve o texto UMA vez, para o super
 * admin repassar. As sessões abertas desse usuário caem na leitura seguinte: a impressão da senha no token deixa
 * de bater (lib/sessao-ativa). O bloqueio por senhas erradas do e-mail é zerado (quem esqueceu a senha costuma
 * estar bloqueado). Na trilha entra de quem foi — nunca a senha.
 */
export async function gerarNovaSenhaDoAdmin(p: { empresaId: string; autorId?: string | null }):
  Promise<{ ok: true; senha: string; admin: { nome: string; email: string } } | Falha> {
  const empresa = await prisma.empresa.findUnique({ where: { id: p.empresaId }, select: { id: true } });
  if (!empresa) return { ok: false, status: 404, erro: MSG_EMPRESA_NAO_ENCONTRADA };
  const admin = await primeiroAdministrador(prisma, p.empresaId);
  if (!admin) return { ok: false, status: 409, erro: MSG_SEM_ADMIN };
  const senha = gerarSenhaProvisoria();
  const hash = await bcrypt.hash(senha, 12);
  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({ where: { id: admin.id }, data: { senha: hash, trocarSenha: true } });
    await registrarEvento(tx, { empresaId: p.empresaId, usuarioId: p.autorId, tipo: "NOVA_SENHA_ADMIN", detalhe: detalheNovaSenhaAdmin(admin) });
  });
  await limparTentativas("LOGIN", { email: admin.email });
  return { ok: true, senha, admin: { nome: admin.nome, email: admin.email } };
}

/* ───────────────────────── Editar os dados da empresa ───────────────────────── */

export const editarEmpresaSchema = novaEmpresaSchema.omit({ admin: true }).strict();
export type DadosEditados = z.infer<typeof editarEmpresaSchema>;

const SELECT_DADOS = { nome: true, nomeFantasia: true, cnpj: true, email: true, telefone: true } as const;
const comoDados = (e: { nome: string; nomeFantasia: string | null; cnpj: string; email: string; telefone: string | null }): DadosEmpresa =>
  ({ razaoSocial: e.nome, nomeFantasia: e.nomeFantasia, cnpj: e.cnpj, email: e.email, telefone: e.telefone });

/**
 * Editar razão social, nome fantasia, CNPJ (válido e único entre as empresas), e-mail e telefone. O que mudou vai
 * para a trilha num evento só ("Campo: antes → depois", uma linha por campo). Nada mudou: nada é gravado.
 */
export async function editarEmpresa(p: { id: string; dados: DadosEditados; autorId?: string | null }):
  Promise<{ ok: true; alterado: boolean; empresa: DadosEmpresa } | Falha> {
  const atual = await prisma.empresa.findUnique({ where: { id: p.id }, select: SELECT_DADOS });
  if (!atual) return { ok: false, status: 404, erro: MSG_EMPRESA_NAO_ENCONTRADA };
  const d = p.dados;
  const depois: DadosEmpresa = { razaoSocial: d.razaoSocial, nomeFantasia: d.nomeFantasia || null, cnpj: formatarCnpj(d.cnpj), email: d.email, telefone: d.telefone || null };
  const mudancas = diferencasEmpresa(comoDados(atual), depois);
  if (!mudancas.length) return { ok: true, alterado: false, empresa: comoDados(atual) };
  if (digitos(depois.cnpj!) !== digitos(atual.cnpj) && await cnpjDeOutraEmpresa(depois.cnpj!, p.id)) return { ok: false, status: 409, erro: MSG_CNPJ_EM_USO };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.empresa.update({ where: { id: p.id }, data: { nome: depois.razaoSocial!, nomeFantasia: depois.nomeFantasia, cnpj: depois.cnpj!, email: depois.email!, telefone: depois.telefone } });
      await registrarEvento(tx, { empresaId: p.id, usuarioId: p.autorId, tipo: "DADOS_EDITADOS", detalhe: mudancas.join("\n") });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, status: 409, erro: MSG_CNPJ_EM_USO };
    throw e;
  }
  return { ok: true, alterado: true, empresa: depois };
}

/** O modal de edição: os dados de agora e a trilha recente (com o nome de quem fez). */
export async function detalheDaEmpresa(id: string, limite = 20) {
  const empresa = await prisma.empresa.findUnique({ where: { id }, select: SELECT_DADOS });
  if (!empresa) return null;
  // Só a trilha do dono do Frivo: a mesma tabela guarda eventos da própria empresa (ex.: PRECO_TABELA_FATURA, o
  // preço de tabela alterado numa fatura — dado comercial do cliente), que não aparecem aqui
  const eventos = await prisma.empresaEvento.findMany({ where: { empresaId: id, tipo: { in: [...TIPOS_EVENTO_EMPRESA] } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite });
  const ids = [...new Set(eventos.map((e) => e.usuarioId).filter((x): x is string => !!x))];
  const autores = new Map((ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } }) : []).map((u) => [u.id, u.nome]));
  return {
    empresa: comoDados(empresa),
    eventos: eventos.map((e) => ({ id: e.id, tipo: e.tipo, detalhe: e.detalhe, criadoEm: e.criadoEm.toISOString(), autor: e.usuarioId ? autores.get(e.usuarioId) ?? null : null })),
  };
}
