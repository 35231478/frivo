/**
 * Cadastro único, fase 2: as opções de todo campo de escolher cliente ou fornecedor (todos os cadastros ativos da
 * empresa, com o tipo de cada um) e a gravação do tipo que falta ao salvar. Regras e formato do valor em escolha.ts.
 * Sempre na empresa de quem chama; a permissão de marcar o tipo é conferida aqui, no servidor.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode as podeFn } from "@/lib/permissoes";
import { podePerfilFornecedor, textoDoTipo } from "@/lib/clientes/perfis";
import { marcarFornecedorAoLancar, trocarPerfil, type Permite } from "@/lib/clientes/perfis-server";
import type { QuemAlterou } from "@/lib/clientes/alteracoes-server";
import { lerEscolha, telefonesDoCadastro, PREFIXO_CADASTRO_CLIENTE, PREFIXO_SO_FORNECEDOR, type OpcaoEscolha, type PapelEscolha } from "@/lib/clientes/escolha";

type Tx = Prisma.TransactionClient;

/** O que a pessoa pode marcar ao salvar (as mesmas permissões da troca de etiqueta na lista e no cadastro) */
export function permiteDoUsuario(u: { permissoes: unknown; role: string }): Permite {
  const p = (m: string, a: string) => podeFn(u.permissoes as never, m as never, a as never, u.role as never);
  return { clienteEditar: p("clientes", "editar"), clienteCriar: p("clientes", "criar"), fornecedor: podePerfilFornecedor(p) };
}

/**
 * As opções do campo: todo cadastro ativo da empresa (sem corte: a busca é feita na tela), com o tipo ao lado do nome. Quem não tem o tipo do campo só
 * aparece se a pessoa pode marcá-lo (senão não conseguiria salvar). `comTelefone`: só no papel cliente, para achar pelo
 * número; sem ele, o telefone nem sai do banco.
 */
export async function opcoesDeEscolha(empresaId: string, papel: PapelEscolha, permite: Permite, atual?: string | null, comTelefone = false): Promise<OpcaoEscolha[]> {
  const fones = comTelefone && papel === "cliente";
  const [clientes, avulsos] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, perfilCliente: true, telefone: fones, celular: fones, fornecedor: { select: { id: true, perfilFornecedor: true, ativo: true } } },
      orderBy: { nome: "asc" },
    }),
    prisma.fornecedor.findMany({
      where: { empresaId, ativo: true, clienteId: null },
      select: { id: true, nome: true, documento: true, perfilFornecedor: true, telefone: fones },
      orderBy: { nome: "asc" },
    }),
  ]);
  const opcoes: OpcaoEscolha[] = [];
  for (const c of clientes) {
    const eCliente = c.perfilCliente !== false;
    const eFornecedor = !!c.fornecedor && c.fornecedor.perfilFornecedor !== false && c.fornecedor.ativo;
    if (!eCliente && !eFornecedor) continue;
    const tipo = textoDoTipo({ cliente: eCliente, fornecedor: eFornecedor });
    const base = { nome: c.nome, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, tipo, ...(fones ? { telefones: telefonesDoCadastro(c) } : {}) };
    if (papel === "cliente") {
      if (eCliente) opcoes.push({ ...base, valor: c.id, falta: false });
      else if (permite.clienteEditar) opcoes.push({ ...base, valor: `${PREFIXO_CADASTRO_CLIENTE}${c.id}`, falta: true });
    } else if (eFornecedor) opcoes.push({ ...base, valor: c.fornecedor!.id, falta: false });
    else if (permite.fornecedor) opcoes.push({ ...base, valor: `${PREFIXO_CADASTRO_CLIENTE}${c.id}`, falta: true });
  }
  for (const f of avulsos) {
    if (f.perfilFornecedor === false) continue;
    const base = { nome: f.nome, nomeFantasia: null, cpfCnpj: f.documento, tipo: textoDoTipo({ cliente: false, fornecedor: true }), ...(fones ? { telefones: telefonesDoCadastro(f) } : {}) };
    if (papel === "fornecedor") opcoes.push({ ...base, valor: f.id, falta: false });
    else if (permite.clienteCriar) opcoes.push({ ...base, valor: `${PREFIXO_SO_FORNECEDOR}${f.id}`, falta: true });
  }
  const chave = (o: OpcaoEscolha) => (o.nomeFantasia || o.nome).toLocaleLowerCase("pt-BR");
  opcoes.sort((a, b) => chave(a).localeCompare(chave(b), "pt-BR"));
  // A conta aberta para editar pode estar com um cadastro inativo: ele vem também, marcado, para o campo mostrar o nome
  const id = (atual ?? "").trim();
  if (id && !id.includes(":") && !opcoes.some((o) => o.valor === id)) {
    const r = papel === "cliente"
      ? await prisma.cliente.findFirst({ where: { id, empresaId }, select: { nome: true, nomeFantasia: true, cpfCnpj: true } })
      : await prisma.fornecedor.findFirst({ where: { id, empresaId }, select: { nome: true, documento: true } }).then((f) => f && { nome: f.nome, nomeFantasia: null, cpfCnpj: f.documento });
    if (r) opcoes.push({ valor: id, nome: `${r.nome} (inativo)`, nomeFantasia: r.nomeFantasia ? `${r.nomeFantasia} (inativo)` : null, cpfCnpj: r.cpfCnpj, tipo: papel === "cliente" ? "Cliente" : "Fornecedor", falta: false });
  }
  return opcoes;
}

export type EscolhaResolvida =
  | { ok: true; id: string | null; marcou: boolean; nome?: string }
  | { ok: false; motivo: string; status: 400 | 403 };

const SEM_PERMISSAO = (papel: PapelEscolha) => papel === "cliente"
  ? "Sem permissão para marcar a etiqueta Cliente (Clientes › Editar). Fale com o administrador."
  : "Sem permissão para marcar a etiqueta Fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador.";

/**
 * Ao salvar: devolve o id que a rota grava (clienteId no papel cliente, fornecedorId no papel fornecedor). Valor
 * sem prefixo volta como veio (a rota confere como sempre). Com prefixo, marca o tipo que falta, com a linha no
 * Histórico do cadastro, na transação de quem chama. Recusa: outra empresa, cadastro inativo e falta de permissão.
 */
export async function resolverEscolha(tx: Tx, quem: QuemAlterou, papel: PapelEscolha, valor: string | null | undefined, permite: Permite): Promise<EscolhaResolvida> {
  const l = lerEscolha(papel, valor);
  if (l.tipo === "vazio") return { ok: true, id: null, marcou: false };
  if (l.tipo === "direto") return { ok: true, id: l.id, marcou: false };
  const { empresaId } = quem;

  if (papel === "fornecedor") {
    if (l.tipo !== "cadastro") return { ok: false, motivo: "Cadastro não encontrado. Atualize a página.", status: 400 };
    if (!permite.fornecedor) return { ok: false, motivo: SEM_PERMISSAO(papel), status: 403 };
    const r = await marcarFornecedorAoLancar(tx, quem, l.clienteId, permite.fornecedor);
    return r.ok ? { ok: true, id: r.fornecedorId, marcou: r.marcou, nome: r.nome } : { ok: false, motivo: r.motivo, status: 400 };
  }

  // Papel cliente
  if (l.tipo === "cadastro") {
    const c = await tx.cliente.findFirst({ where: { id: l.clienteId, empresaId }, select: { id: true, ativo: true, nome: true, nomeFantasia: true, perfilCliente: true } });
    if (!c) return { ok: false, motivo: "Cadastro não encontrado. Atualize a página.", status: 400 };
    const nome = c.nomeFantasia || c.nome;
    if (!c.ativo) return { ok: false, motivo: `${nome} está inativo: reative o cadastro antes de salvar.`, status: 400 };
    if (c.perfilCliente) return { ok: true, id: c.id, marcou: false, nome };
    if (!permite.clienteEditar) return { ok: false, motivo: SEM_PERMISSAO(papel), status: 403 };
    const r = await trocarPerfil(tx, quem, { tipo: "cliente", id: c.id }, "cliente", true, permite);
    if (r.status === "recusado") return { ok: false, motivo: r.motivo, status: 400 };
    return { ok: true, id: c.id, marcou: r.status === "feito", nome };
  }

  const f = await tx.fornecedor.findFirst({ where: { id: l.fornecedorId, empresaId }, select: { id: true, nome: true, ativo: true, clienteId: true } });
  if (!f) return { ok: false, motivo: "Cadastro não encontrado. Atualize a página.", status: 400 };
  if (!f.ativo) return { ok: false, motivo: `${f.nome} está inativo: reative o cadastro antes de salvar.`, status: 400 };
  // Já ganhou a etiqueta Cliente (por outra tela, depois que o campo carregou): segue com o cliente ligado
  if (f.clienteId) return resolverEscolha(tx, quem, "cliente", `${PREFIXO_CADASTRO_CLIENTE}${f.clienteId}`, permite);
  if (!permite.clienteCriar) return { ok: false, motivo: "Sem permissão para marcar a etiqueta Cliente (Clientes › Criar). Fale com o administrador.", status: 403 };
  const r = await trocarPerfil(tx, quem, { tipo: "fornecedor", id: f.id }, "cliente", true, permite);
  if (r.status === "recusado") return { ok: false, motivo: r.motivo, status: 400 };
  const ligado = await tx.fornecedor.findFirst({ where: { id: f.id, empresaId }, select: { clienteId: true } });
  if (!ligado?.clienteId) return { ok: false, motivo: "Cadastro não encontrado. Atualize a página.", status: 400 };
  return { ok: true, id: ligado.clienteId, marcou: r.status === "feito", nome: f.nome };
}

/**
 * Atalho para as rotas: abre a transação, resolve e devolve o id (ou a recusa pronta para o NextResponse). Use
 * quando a rota não grava a conta na mesma transação; marcar o tipo é idempotente (salvar de novo não repete).
 */
export async function resolverEscolhaNaRota(u: { empresaId: string; id?: string | null; name?: string | null; permissoes: unknown; role: string }, papel: PapelEscolha, valor: string | null | undefined): Promise<EscolhaResolvida> {
  const l = lerEscolha(papel, valor);
  if (l.tipo === "vazio") return { ok: true, id: null, marcou: false };
  if (l.tipo === "direto") return { ok: true, id: l.id, marcou: false };
  const quem: QuemAlterou = { empresaId: u.empresaId, usuarioId: u.id ?? null, usuarioNome: u.name || "Usuário" };
  return comNovaTentativa(() => prisma.$transaction((tx) => resolverEscolha(tx, quem, papel, valor, permiteDoUsuario(u))));
}

/** Dois lançamentos no mesmo instante criam a mesma etiqueta: o que chegou depois tenta de novo e usa a já criada */
async function comNovaTentativa<T>(fazer: () => Promise<T>): Promise<T> {
  try { return await fazer(); } catch (e) {
    if ((e as { code?: string })?.code !== "P2002") throw e;
    return fazer();
  }
}

/** Desfaz a transação da conferência (nada fica gravado) levando o resultado junto */
class DesfazerConferencia extends Error {
  constructor(readonly resultado: EscolhaResolvida) { super("conferência desfeita"); }
}

/**
 * Confere a escolha SEM gravar: roda as mesmas regras (permissão, empresa, inativo) numa transação desfeita. Assim a
 * rota faz as conferências dela antes e só marca a etiqueta quando for gravar de fato.
 */
export async function conferirEscolha(u: UsuarioDaRota, papel: PapelEscolha, valor: string | null | undefined): Promise<EscolhaResolvida> {
  const quem: QuemAlterou = { empresaId: u.empresaId, usuarioId: u.id ?? null, usuarioNome: u.name || "Usuário" };
  return conferirEscolhaSemGravar(prisma, quem, papel, valor, permiteDoUsuario(u));
}

/** O mesmo, para quem já tem `quem` e `permite` (a conciliação, os testes) */
export async function conferirEscolhaSemGravar(db: typeof prisma, quem: QuemAlterou, papel: PapelEscolha, valor: string | null | undefined, permite: Permite): Promise<EscolhaResolvida> {
  const l = lerEscolha(papel, valor);
  if (l.tipo === "vazio") return { ok: true, id: null, marcou: false };
  if (l.tipo === "direto") return { ok: true, id: l.id, marcou: false };
  try {
    await comNovaTentativa(() => db.$transaction(async (tx) => { throw new DesfazerConferencia(await resolverEscolha(tx, quem, papel, valor, permite)); }));
  } catch (e) {
    if (e instanceof DesfazerConferencia) return e.resultado;
    throw e;
  }
  return { ok: false, motivo: "Cadastro não encontrado. Atualize a página.", status: 400 };
}

type UsuarioDaRota = { empresaId: string; id?: string | null; name?: string | null; permissoes: unknown; role: string };

/**
 * O caminho curto das rotas: resolve o valor do campo e devolve o id para gravar, ou a resposta de erro pronta (no
 * campo de quem chama). Valor sem prefixo passa direto, sem consulta: a rota segue conferindo como sempre.
 */
export async function idDaEscolha(u: UsuarioDaRota, papel: PapelEscolha, valor: string | null | undefined, campo: string): Promise<{ ok: true; id: string | null; marcou: boolean } | { ok: false; resposta: Response }> {
  const r = await resolverEscolhaNaRota(u, papel, valor);
  if (r.ok) return { ok: true, id: r.id, marcou: r.marcou };
  const { erroNoCampo } = await import("@/lib/forms/erros-server");
  return { ok: false, resposta: erroNoCampo(campo, r.motivo, r.status) };
}

/**
 * O roteiro das rotas de salvar: `prepararEscolha` confere (sem gravar) e diz o id que já existe para as conferências
 * da rota (null quando o cadastro ainda vai nascer, como quem é só Fornecedor no papel cliente); `gravar()` marca a
 * etiqueta e devolve o id final, logo antes de a rota gravar o documento.
 */
export async function prepararEscolha(u: UsuarioDaRota, papel: PapelEscolha, valor: string | null | undefined, campo: string): Promise<
  | { ok: true; marca: boolean; paraConferir: string | null; gravar: () => Promise<{ ok: true; id: string | null } | { ok: false; resposta: Response }> }
  | { ok: false; resposta: Response }
> {
  const l = lerEscolha(papel, valor);
  if (l.tipo === "vazio") return { ok: true, marca: false, paraConferir: null, gravar: async () => ({ ok: true, id: null }) };
  if (l.tipo === "direto") return { ok: true, marca: false, paraConferir: l.id, gravar: async () => ({ ok: true, id: l.id }) };
  const r = await conferirEscolha(u, papel, valor);
  if (!r.ok) {
    const { erroNoCampo } = await import("@/lib/forms/erros-server");
    return { ok: false, resposta: erroNoCampo(campo, r.motivo, r.status) };
  }
  const paraConferir = papel === "cliente" && l.tipo === "cadastro" ? l.clienteId : null;
  return {
    ok: true, marca: true, paraConferir,
    gravar: async () => {
      const g = await idDaEscolha(u, papel, valor, campo);
      return g.ok ? { ok: true, id: g.id } : g;
    },
  };
}

/** Para quem grava por uma função que lança erro (a recorrência de compras): o `gravar()` que lança no lugar de responder */
export function fornecedorAoGravar(gravar: () => Promise<{ ok: true; id: string | null } | { ok: false; resposta: Response }>) {
  return async () => {
    const g = await gravar();
    if (g.ok) return g.id;
    const corpo = (await g.resposta.json().catch(() => ({}))) as { erro?: string };
    const { ErroRecorrencia } = await import("@/lib/compras/recorrencia-server");
    throw new ErroRecorrencia(g.resposta.status, corpo.erro ?? "Cadastro não encontrado. Atualize a página.");
  };
}

/** Quem marca a etiqueta numa gravação que não tem campo de escolher (nota, importação): o nome e a permissão */
export interface MarcarSemCampo { usuarioId: string | null; usuarioNome: string; podeFornecedor: boolean; podeCliente: boolean }

export function marcarSemCampo(u: UsuarioDaRota): MarcarSemCampo {
  const p = permiteDoUsuario(u);
  return { usuarioId: u.id ?? null, usuarioNome: u.name || "Usuário", podeFornecedor: p.fornecedor, podeCliente: p.clienteCriar };
}

const digitosDoc = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/**
 * Nota de compra, nota recebida e importação de despesas acham o fornecedor pelo CPF/CNPJ. Sem fornecedor com o
 * documento, procura nos clientes da empresa: achou (ativo) e quem grava pode marcar Fornecedor, o cadastro ganha a
 * etiqueta (com a linha no Histórico) e volta o fornecedor ligado a ele. Senão, null: quem chama segue como antes.
 */
export async function fornecedorDoClienteComDocumento(empresaId: string, documento: string, marcar: MarcarSemCampo | null | undefined, db: Tx | null = null) {
  const d = digitosDoc(documento);
  if (!marcar?.podeFornecedor || (d.length !== 11 && d.length !== 14)) return null;
  const candidatos = await (db ?? prisma).cliente.findMany({
    where: { empresaId, ativo: true, cpfCnpj: { contains: d.slice(-2) } },
    select: { id: true, cpfCnpj: true },
  });
  const c = candidatos.find((x) => digitosDoc(x.cpfCnpj) === d);
  if (!c) return null;
  const quem: QuemAlterou = { empresaId, usuarioId: marcar.usuarioId, usuarioNome: marcar.usuarioNome };
  const r = db
    ? await marcarFornecedorAoLancar(db, quem, c.id, true)
    : await prisma.$transaction((tx) => marcarFornecedorAoLancar(tx, quem, c.id, true));
  return r.ok ? { fornecedorId: r.fornecedorId, nome: r.nome, documento: r.documento, marcou: r.marcou } : null;
}

/**
 * O inverso, para a importação de receitas: o cliente pelo CPF/CNPJ entre os só Fornecedor. Achou e quem grava pode
 * criar cliente, o cadastro ganha a etiqueta Cliente (com o Histórico) e volta o cliente ligado. Senão, null.
 */
export async function clienteDoFornecedorComDocumento(empresaId: string, documento: string, marcar: MarcarSemCampo | null | undefined, db: Tx | null = null) {
  const d = digitosDoc(documento);
  if (!marcar?.podeCliente || (d.length !== 11 && d.length !== 14)) return null;
  const candidatos = await (db ?? prisma).fornecedor.findMany({
    where: { empresaId, ativo: true, clienteId: null, documento: { contains: d.slice(-2) } },
    select: { id: true, documento: true },
  });
  const f = candidatos.find((x) => digitosDoc(x.documento) === d);
  if (!f) return null;
  const quem: QuemAlterou = { empresaId, usuarioId: marcar.usuarioId, usuarioNome: marcar.usuarioNome };
  const permite: Permite = { clienteEditar: false, clienteCriar: true, fornecedor: false };
  const r = db
    ? await resolverEscolha(db, quem, "cliente", `${PREFIXO_SO_FORNECEDOR}${f.id}`, permite)
    : await prisma.$transaction((tx) => resolverEscolha(tx, quem, "cliente", `${PREFIXO_SO_FORNECEDOR}${f.id}`, permite));
  return r.ok && r.id ? { clienteId: r.id, marcou: r.marcou } : null;
}
