/**
 * Cadastro único com perfis (Frente F, item 5; tela única desde 22/12) — a parte que grava. Sempre na empresa de quem
 * chama. Regras em lib/clientes/perfis.ts.
 *  - Marcar Fornecedor num cliente: o fornecedor já ligado volta a ter a etiqueta; senão, o de MESMO CPF/CNPJ na
 *    empresa (só os dígitos) é ligado (sem criar repetido); senão, cria um.
 *  - Desmarcar Fornecedor: só a etiqueta (fornecedores.perfil_fornecedor = false). A ligação e as contas ficam: o
 *    cadastro continua uma linha só na lista.
 *  - Marcar Cliente em quem existe só como fornecedor: o cliente de mesmo CPF/CNPJ é ligado; senão, cria o cliente
 *    com os dados do fornecedor e liga. Desmarcar Cliente: só clientes.perfil_cliente = false.
 *  - Pelo menos uma etiqueta; tirar uma com conta em aberto pede confirmação (aviso com a quantidade).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { avisoContasEmAberto, MSG_UM_PERFIL, type IdPerfil, type ResultadoPerfil } from "@/lib/clientes/perfis";
import { registrarAlteracaoCliente, type QuemAlterou } from "@/lib/clientes/alteracoes-server";
import { faltandoNoCliente, resumoFaltando, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { temEndereco } from "@/lib/clientes/endereco-principal";
import { STATUS_RECEBER_EM_ABERTO } from "@/lib/financeiro-status";
import { STATUS_PAGAR_EM_ABERTO } from "@/lib/financeiro/fluxo-caixa";

type Tx = Prisma.TransactionClient;
type Db = Pick<typeof prisma, "fornecedor" | "fornecedorContato" | "contatoCliente" | "fornecedorMarcadorVinculo" | "clienteMarcadorVinculo">;
interface ClienteDoPerfil { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj: string | null; tipoPessoa?: string | null; telefone?: string | null; celular?: string | null; email?: string | null }

/** Fornecedor da empresa com os mesmos dígitos de documento (gravado com ou sem pontuação) */
export async function fornecedorComMesmoDocumento(db: Db, empresaId: string, doc: string) {
  const d = digitos(doc);
  if (d.length !== 11 && d.length !== 14) return null;
  const candidatos = await db.fornecedor.findMany({
    where: { empresaId, documento: { contains: d.slice(-2) } },
    select: { id: true, nome: true, documento: true, clienteId: true },
  });
  return candidatos.find((f) => digitos(f.documento ?? "") === d) ?? null;
}

/** Cliente da empresa com os mesmos dígitos de documento (na transação de quem chama) */
async function clienteComMesmoDocumentoTx(db: Tx, empresaId: string, doc: string) {
  const d = digitos(doc);
  if (d.length !== 11 && d.length !== 14) return null;
  const candidatos = await db.cliente.findMany({
    where: { empresaId, cpfCnpj: { contains: d.slice(-2) } },
    select: { id: true, cpfCnpj: true, perfilCliente: true, fornecedor: { select: { id: true } } },
  });
  return candidatos.find((c) => digitos(c.cpfCnpj) === d) ?? null;
}

/**
 * Quem era só fornecedor ganhou (ou foi ligado a) um cliente: os contatos e os marcadores dele aparecem no cadastro do
 * cliente. Só acrescenta (o contato de mesmo nome e o marcador que o cliente já tem ficam como estão); os do fornecedor
 * não são apagados. No formulário, os contatos já vêm no corpo do cliente: lá não passa por aqui.
 */
export async function levarContatosEMarcadores(db: Db, empresaId: string, fornecedorId: string, clienteId: string) {
  const [contatos, jaTem, marcadores] = await Promise.all([
    db.fornecedorContato.findMany({ where: { fornecedorId, empresaId }, orderBy: { criadoEm: "asc" } }),
    db.contatoCliente.findMany({ where: { clienteId, empresaId }, select: { nome: true, principal: true, ativo: true } }),
    db.fornecedorMarcadorVinculo.findMany({ where: { fornecedorId, empresaId }, select: { marcadorId: true } }),
  ]);
  const nomes = new Set(jaTem.map((c) => c.nome.trim().toLowerCase()));
  const temPrincipal = jaTem.some((c) => c.principal && c.ativo);
  const novos = contatos.filter((c) => !nomes.has(c.nome.trim().toLowerCase()));
  if (novos.length) await db.contatoCliente.createMany({ data: novos.map(({ nome, cargo, tipo, telefone, whatsapp, email, principal }) => ({ empresaId, clienteId, nome, cargo, tipo, telefone, whatsapp, email, principal: principal && !temPrincipal })) });
  if (marcadores.length) await db.clienteMarcadorVinculo.createMany({ data: marcadores.map(({ marcadorId }) => ({ clienteId, marcadorId, empresaId })), skipDuplicates: true });
}

/**
 * Marca (ligar) ou desmarca a etiqueta Fornecedor de um cliente. `fornecedorId`: ligar a ESTE fornecedor (o cadastro
 * só de fornecedor que ganhou a etiqueta Cliente no formulário), em vez de procurar pelo documento.
 */
export async function aplicarPerfilFornecedor(empresaId: string, cliente: ClienteDoPerfil, ligar: boolean, db: Db = prisma, fornecedorId?: string): Promise<ResultadoPerfil> {
  const ligado = await db.fornecedor.findFirst({ where: { empresaId, clienteId: cliente.id }, select: { id: true, perfilFornecedor: true } });
  if (!ligar) {
    if (!ligado || !ligado.perfilFornecedor) return { acao: "nada" };
    await db.fornecedor.update({ where: { id: ligado.id }, data: { perfilFornecedor: false } });
    return { acao: "desligado", fornecedorId: ligado.id };
  }
  if (ligado) {
    if (ligado.perfilFornecedor) return { acao: "nada" };
    await db.fornecedor.update({ where: { id: ligado.id }, data: { perfilFornecedor: true } });
    return { acao: "religado", fornecedorId: ligado.id };
  }
  if (fornecedorId) {
    const f = await db.fornecedor.findFirst({ where: { id: fornecedorId, empresaId }, select: { id: true, nome: true, clienteId: true } });
    if (!f) return { acao: "recusado", motivo: "Fornecedor não encontrado. Atualize a página." };
    if (f.clienteId) return { acao: "recusado", motivo: `O fornecedor ${f.nome} já está ligado a outro cadastro.` };
    await db.fornecedor.update({ where: { id: f.id }, data: { clienteId: cliente.id, perfilFornecedor: true } });
    return { acao: "religado", fornecedorId: f.id };
  }
  // Cadastro estrangeiro não tem CPF/CNPJ: não há como achar o repetido, cria sem documento
  const doc = cliente.tipoPessoa === "ESTRANGEIRA" ? "" : cliente.cpfCnpj;
  const existente = doc ? await fornecedorComMesmoDocumento(db, empresaId, doc) : null;
  if (existente) {
    if (existente.clienteId) return { acao: "recusado", motivo: `O fornecedor ${existente.nome}, de mesmo CPF/CNPJ, já está ligado a outro cliente.` };
    await db.fornecedor.update({ where: { id: existente.id }, data: { clienteId: cliente.id, ativo: true, perfilFornecedor: true } });
    await levarContatosEMarcadores(db, empresaId, existente.id, cliente.id);
    return { acao: "ligado-existente", fornecedorId: existente.id, nome: existente.nome };
  }
  const d = digitos(doc);
  const criado = await db.fornecedor.create({
    data: {
      empresaId, clienteId: cliente.id, nome: cliente.nome,
      documento: d.length === 11 || d.length === 14 ? d : null,
      telefone: cliente.telefone || cliente.celular || null, email: cliente.email || null,
    },
    select: { id: true },
  });
  return { acao: "criado", fornecedorId: criado.id };
}

interface DadosEmComum { nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; tipoPessoa?: string | null; telefone?: string | null; celular?: string | null; email?: string | null }

/**
 * O cadastro do cliente mudou: o fornecedor ligado acompanha o nome, o CPF/CNPJ, o telefone e o e-mail, mas só no campo
 * que estava igual ao do cliente (o que foi escrito de propósito no fornecedor fica). As contas já lançadas não mudam.
 */
export async function acompanharFornecedorLigado(db: Db, empresaId: string, clienteId: string, antes: DadosEmComum, depois: DadosEmComum): Promise<void> {
  const f = await db.fornecedor.findFirst({ where: { empresaId, clienteId }, select: { id: true, nome: true, documento: true, telefone: true, email: true } });
  if (!f) return;
  const exibido = (c: DadosEmComum) => c.nomeFantasia || c.nome;
  const vazio = (v?: string | null) => v?.trim() || null;
  const doc = (c: DadosEmComum) => { const d = c.tipoPessoa === "ESTRANGEIRA" ? "" : digitos(c.cpfCnpj ?? ""); return d.length === 11 || d.length === 14 ? d : null; };
  const fone = (c: DadosEmComum) => vazio(c.telefone) ?? vazio(c.celular);
  const data: { nome?: string; documento?: string | null; telefone?: string | null; email?: string | null } = {};
  const nome = f.nome === antes.nome ? depois.nome : f.nome === exibido(antes) ? exibido(depois) : f.nome;
  if (nome !== f.nome) data.nome = nome;
  if ((digitos(f.documento ?? "") || null) === doc(antes) && doc(depois) !== doc(antes)) {
    // O CPF/CNPJ de outro fornecedor não se repete: fica o de antes
    const outro = doc(depois) ? await fornecedorComMesmoDocumento(db, empresaId, doc(depois)!) : null;
    if (!outro || outro.id === f.id) data.documento = doc(depois);
  }
  if (vazio(f.telefone) === fone(antes) && fone(depois) !== fone(antes)) data.telefone = fone(depois);
  if (vazio(f.email) === vazio(antes.email) && vazio(depois.email) !== vazio(antes.email)) data.email = vazio(depois.email);
  if (Object.keys(data).length) await db.fornecedor.update({ where: { id: f.id }, data });
}

/* ───────── Troca de etiqueta na lista (uma linha ou em lote), com Desfazer ───────── */

export type TipoAlvo = "cliente" | "fornecedor";
export interface Alvo { tipo: TipoAlvo; id: string }

/** Como voltar ao que era (o Desfazer da tela): sempre só colunas de etiqueta ou a ligação feita agora */
export type Desfazer =
  | { op: "perfil-cliente"; clienteId: string; valor: boolean }
  | { op: "perfil-fornecedor"; fornecedorId: string; valor: boolean }
  | { op: "desligar"; fornecedorId: string };

export type ResultadoTroca =
  | { status: "feito"; nome: string; desfazer: Desfazer }
  | { status: "nada"; nome: string }
  | { status: "aviso"; nome: string; aviso: string }
  | { status: "recusado"; nome: string; motivo: string };

export interface Permite { clienteEditar: boolean; clienteCriar: boolean; fornecedor: boolean }

const SEM_PERMISSAO_CLIENTE = "Sem permissão para mudar a etiqueta Cliente (Clientes › Editar). Fale com o administrador.";
const SEM_PERMISSAO_FORNECEDOR = "Sem permissão para mudar a etiqueta Fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador.";

async function contasEmAberto(db: Tx, empresaId: string, perfil: IdPerfil, ids: { clienteId?: string; fornecedorId?: string }) {
  if (perfil === "cliente" && ids.clienteId)
    return db.contaReceber.count({ where: { empresaId, clienteId: ids.clienteId, status: { in: [...STATUS_RECEBER_EM_ABERTO] } } });
  if (perfil === "fornecedor" && ids.fornecedorId)
    return db.contaPagar.count({ where: { empresaId, fornecedorId: ids.fornecedorId, status: { in: [...STATUS_PAGAR_EM_ABERTO] } } });
  return 0;
}
const avisoContas = (nome: string, perfil: IdPerfil, n: number) => avisoContasEmAberto(perfil, n, nome);

/**
 * Marca ou desmarca UMA etiqueta de UM cadastro, dentro da transação de quem chama. Sem `confirmar`, tirar uma
 * etiqueta com conta em aberto não grava: volta o aviso para a tela perguntar.
 */
export async function trocarPerfil(
  tx: Tx, quem: QuemAlterou, alvo: Alvo, perfil: IdPerfil, marcar: boolean, permite: Permite, confirmar = false,
): Promise<ResultadoTroca> {
  const { empresaId } = quem;
  if (alvo.tipo === "cliente") {
    const c = await tx.cliente.findFirst({
      where: { id: alvo.id, empresaId },
      select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, tipoPessoa: true, telefone: true, celular: true, email: true, perfilCliente: true, fornecedor: { select: { id: true, perfilFornecedor: true } } },
    });
    if (!c) return { status: "recusado", nome: "Cadastro", motivo: "Cadastro não encontrado. Atualize a página." };
    const nome = c.nomeFantasia || c.nome;
    const temFornecedor = !!c.fornecedor?.perfilFornecedor;
    const antes = { perfilCliente: c.perfilCliente, perfilFornecedor: temFornecedor };
    if (perfil === "cliente") {
      if (!permite.clienteEditar) return { status: "recusado", nome, motivo: SEM_PERMISSAO_CLIENTE };
      if (c.perfilCliente === marcar) return { status: "nada", nome };
      if (!marcar) {
        if (!temFornecedor) return { status: "recusado", nome, motivo: MSG_UM_PERFIL };
        const n = confirmar ? 0 : await contasEmAberto(tx, empresaId, "cliente", { clienteId: c.id });
        if (n) return { status: "aviso", nome, aviso: avisoContas(nome, "cliente", n) };
      }
      await tx.cliente.update({ where: { id: c.id }, data: { perfilCliente: marcar } });
      await registrarAlteracaoCliente(tx, c.id, "ATUALIZADO", quem, antes, { ...antes, perfilCliente: marcar });
      return { status: "feito", nome, desfazer: { op: "perfil-cliente", clienteId: c.id, valor: !marcar } };
    }
    if (!permite.fornecedor) return { status: "recusado", nome, motivo: SEM_PERMISSAO_FORNECEDOR };
    if (temFornecedor === marcar) return { status: "nada", nome };
    if (!marcar) {
      if (!c.perfilCliente) return { status: "recusado", nome, motivo: MSG_UM_PERFIL };
      const n = confirmar ? 0 : await contasEmAberto(tx, empresaId, "fornecedor", { fornecedorId: c.fornecedor!.id });
      if (n) return { status: "aviso", nome, aviso: avisoContas(nome, "fornecedor", n) };
    }
    const r = await aplicarPerfilFornecedor(empresaId, c, marcar, tx);
    if (r.acao === "recusado") return { status: "recusado", nome, motivo: r.motivo };
    if (r.acao === "nada") return { status: "nada", nome };
    await registrarAlteracaoCliente(tx, c.id, "ATUALIZADO", quem, antes, { ...antes, perfilFornecedor: marcar });
    const desfazer: Desfazer = r.acao === "ligado-existente"
      ? { op: "desligar", fornecedorId: r.fornecedorId }
      : { op: "perfil-fornecedor", fornecedorId: r.fornecedorId, valor: !marcar };
    return { status: "feito", nome, desfazer };
  }

  // Quem existe só como fornecedor (sem cliente ligado)
  const f = await tx.fornecedor.findFirst({
    where: { id: alvo.id, empresaId, clienteId: null },
    select: { id: true, nome: true, documento: true, telefone: true, email: true, perfilFornecedor: true, ...CADASTRO_COMPLETO_FORNECEDOR },
  });
  if (!f) return { status: "recusado", nome: "Cadastro", motivo: "Cadastro não encontrado. Atualize a página." };
  const nome = f.nome;
  if (perfil === "fornecedor") {
    if (!permite.fornecedor) return { status: "recusado", nome, motivo: SEM_PERMISSAO_FORNECEDOR };
    if (f.perfilFornecedor === marcar) return { status: "nada", nome };
    if (!marcar) return { status: "recusado", nome, motivo: MSG_UM_PERFIL };
    await tx.fornecedor.update({ where: { id: f.id }, data: { perfilFornecedor: true } });
    return { status: "feito", nome, desfazer: { op: "perfil-fornecedor", fornecedorId: f.id, valor: false } };
  }
  if (!marcar) return { status: "nada", nome };
  if (!permite.clienteCriar) return { status: "recusado", nome, motivo: "Sem permissão para marcar a etiqueta Cliente (Clientes › Criar). Fale com o administrador." };
  // Já existe cliente com o mesmo CPF/CNPJ: liga a ele (nunca cria outro)
  const mesmo = f.documento ? await clienteComMesmoDocumentoTx(tx, empresaId, f.documento) : null;
  if (mesmo?.fornecedor) return { status: "recusado", nome, motivo: "Já existe um cadastro com este CPF/CNPJ ligado a outro fornecedor." };
  // Cliente que nasce aqui segue os obrigatórios do cadastro (Configurações › Cadastro de clientes); o que já existe, não
  if (!mesmo) {
    const cfg = await tx.configuracao.findUnique({ where: { empresaId }, select: { clienteExigirUnidade: true, ...SELECT_PREFERENCIAS_CLIENTE } });
    const falta = resumoFaltando(faltandoNoCliente(cfg, f)) ?? (cfg?.clienteExigirUnidade && !temEndereco(f) ? "Informe o endereço: obrigatório nas preferências da empresa." : null);
    if (falta) return { status: "recusado", nome, motivo: falta };
  }
  const clienteId = mesmo
    ? mesmo.id
    : (await tx.cliente.create({ data: dadosDoClienteDoFornecedor(empresaId, f), select: { id: true } })).id;
  await tx.fornecedor.update({ where: { id: f.id }, data: { clienteId } });
  await levarContatosEMarcadores(tx, empresaId, f.id, clienteId);
  const antes = { perfilCliente: mesmo ? mesmo.perfilCliente : false, perfilFornecedor: f.perfilFornecedor };
  if (mesmo && !mesmo.perfilCliente) await tx.cliente.update({ where: { id: clienteId }, data: { perfilCliente: true } });
  await registrarAlteracaoCliente(tx, clienteId, mesmo ? "ATUALIZADO" : "CRIADO", quem, antes, { ...antes, perfilCliente: true });
  // Desfazer: a etiqueta Cliente sai (o cadastro criado fica, ligado, sem a etiqueta: nada se apaga)
  return { status: "feito", nome, desfazer: { op: "perfil-cliente", clienteId, valor: false } };
}

/* ───────── Fase 2 (22/12): a despesa lançada para quem é só Cliente ───────── */

/** Os cadastros ativos da empresa que são só Cliente (sem a etiqueta Fornecedor): o grupo "Outros cadastros" */
export async function cadastrosSoCliente(empresaId: string) {
  const cs = await prisma.cliente.findMany({
    where: { empresaId, ativo: true, OR: [{ fornecedor: null }, { fornecedor: { perfilFornecedor: false } }] },
    select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true },
    orderBy: { nome: "asc" },
  });
  return cs.map((c) => ({ id: c.id, nome: c.nomeFantasia || c.nome, documento: c.cpfCnpj }));
}

export type FornecedorAoLancar =
  | { ok: true; fornecedorId: string; nome: string; documento: string | null; marcou: boolean }
  | { ok: false; motivo: string };

/**
 * A conta a pagar lançada para um cadastro que é só Cliente: marca a etiqueta Fornecedor (liga ou cria o fornecedor,
 * com a linha no Histórico do cadastro) e devolve o fornecedor que a conta grava. Na transação de quem chama; só na
 * empresa de quem lança. Cadastro inativo não recebe conta nova.
 */
export async function marcarFornecedorAoLancar(tx: Tx, quem: QuemAlterou, clienteId: string, podeFornecedor: boolean): Promise<FornecedorAoLancar> {
  const c = await tx.cliente.findFirst({ where: { id: clienteId, empresaId: quem.empresaId }, select: { ativo: true, nome: true, nomeFantasia: true } });
  if (!c) return { ok: false, motivo: "Cadastro não encontrado. Atualize a página." };
  if (!c.ativo) return { ok: false, motivo: `${c.nomeFantasia || c.nome} está inativo: reative o cadastro antes de lançar.` };
  const r = await trocarPerfil(tx, quem, { tipo: "cliente", id: clienteId }, "fornecedor", true, { clienteEditar: false, clienteCriar: false, fornecedor: podeFornecedor });
  if (r.status === "recusado") return { ok: false, motivo: r.motivo };
  const f = await tx.fornecedor.findFirst({ where: { empresaId: quem.empresaId, clienteId, perfilFornecedor: true }, select: { id: true, nome: true, documento: true, ativo: true } });
  if (!f) return { ok: false, motivo: "Cadastro não encontrado. Atualize a página." };
  if (!f.ativo) await tx.fornecedor.update({ where: { id: f.id }, data: { ativo: true } });
  return { ok: true, fornecedorId: f.id, nome: f.nome, documento: f.documento, marcou: r.status === "feito" };
}

/** O que o cadastro só de fornecedor tem além do nome, do documento e do contato (as mesmas colunas do cliente) */
export const CADASTRO_COMPLETO_FORNECEDOR = {
  codigo: true, rg: true, dataNascimento: true, razaoSocial: true, celular: true, pais: true, inscricaoEstadual: true, indicadorInscricaoEstadual: true,
  inscricaoMunicipal: true, cep: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, codigoIbge: true,
} as const;
type CadastroCompleto = Partial<Record<Exclude<keyof typeof CADASTRO_COMPLETO_FORNECEDOR, "dataNascimento">, string | null>> & { dataNascimento?: Date | null };

/** O cliente criado a partir de quem era só fornecedor: nome, documento, contato, endereço e informações fiscais dele */
export function dadosDoClienteDoFornecedor(empresaId: string, f: { nome: string; documento: string | null; telefone: string | null; email: string | null } & CadastroCompleto) {
  const d = digitos(f.documento ?? "");
  const tipoPessoa = d.length === 11 ? "FISICA" as const : d.length === 14 ? "JURIDICA" as const : d || (f.pais && !/^brasil$/i.test(f.pais.trim())) ? "ESTRANGEIRA" as const
    // Sem documento e sem outro país: é daqui, só falta o CPF/CNPJ
    : "JURIDICA" as const;
  const { razaoSocial, ...completo } = Object.fromEntries(Object.keys(CADASTRO_COMPLETO_FORNECEDOR).flatMap((k) => {
    const v = f[k as keyof CadastroCompleto];
    return v ? [[k, v]] : [];
  })) as CadastroCompleto;
  return {
    ...completo, empresaId,
    // No fornecedor, o nome é o de exibição; no cliente, "nome" é a razão social (a da nota) e o de exibição é o fantasia
    nome: razaoSocial || f.nome, ...(razaoSocial && razaoSocial !== f.nome && { nomeFantasia: f.nome }),
    cpfCnpj: d.length === 11 || d.length === 14 ? d : (f.documento?.trim() || null), tipoPessoa, telefone: f.telefone, email: f.email, perfilCliente: true,
  };
}

/** Aplica o Desfazer (só a empresa de quem chama) */
export async function desfazerTroca(tx: Tx, quem: QuemAlterou, d: Desfazer): Promise<boolean> {
  const { empresaId } = quem;
  if (d.op === "perfil-cliente") {
    const c = await tx.cliente.findFirst({ where: { id: d.clienteId, empresaId }, select: { id: true, perfilCliente: true, fornecedor: { select: { perfilFornecedor: true } } } });
    if (!c) return false;
    const antes = { perfilCliente: c.perfilCliente, perfilFornecedor: !!c.fornecedor?.perfilFornecedor };
    await tx.cliente.update({ where: { id: c.id }, data: { perfilCliente: d.valor } });
    await registrarAlteracaoCliente(tx, c.id, "ATUALIZADO", quem, antes, { ...antes, perfilCliente: d.valor });
    return true;
  }
  const f = await tx.fornecedor.findFirst({ where: { id: d.fornecedorId, empresaId }, select: { id: true, clienteId: true, perfilFornecedor: true, cliente: { select: { perfilCliente: true } } } });
  if (!f) return false;
  const antes = { perfilCliente: f.cliente?.perfilCliente ?? false, perfilFornecedor: f.perfilFornecedor };
  if (d.op === "desligar") await tx.fornecedor.update({ where: { id: f.id }, data: { clienteId: null } });
  else await tx.fornecedor.update({ where: { id: f.id }, data: { perfilFornecedor: d.valor } });
  if (f.clienteId) {
    const depois = d.op === "desligar" ? { ...antes, perfilFornecedor: false } : { ...antes, perfilFornecedor: d.valor };
    await registrarAlteracaoCliente(tx, f.clienteId, "ATUALIZADO", quem, antes, depois);
  }
  return true;
}
