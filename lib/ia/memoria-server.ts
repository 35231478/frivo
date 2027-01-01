/**
 * Memória da empresa no banco: ler, corrigir e excluir as regras (Configurações › Memória da empresa). Sempre na empresa
 * da sessão. Enquanto o SQL (prisma/sql/2027-07-26_ia_memoria.sql) não for aplicado, não há regra e nada quebra.
 * Toda mudança fica em ia_uso (origem "ia_memoria"): quem, quando e o quê.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import {
  doClienteId, ehApelido, formatoDoValor, gatilhoDoNome, nomeQuePodeAprender, ONDE_MEMORIA, ROTULO_MEMORIA, textoDoValor, TODOS, type SituacaoMemoria, type TipoMemoria,
} from "@/lib/ia/memoria";

export const ORIGEM_MEMORIA = "ia_memoria";

export const semTabelaDaMemoria = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2021" || (e instanceof Error && /ia_memoria.*(does not exist|não existe)/i.test(e.message));

/** Sem a tabela, o valor de reserva; qualquer outro erro segue */
export async function comMemoria<T>(f: () => Promise<T>, reserva: T): Promise<T> {
  try { return await f(); } catch (e) { if (semTabelaDaMemoria(e)) return reserva; throw e; }
}

type Banco = Prisma.TransactionClient;
export interface AutorMemoria { empresaId: string; usuarioId: string }

/** Os cadastros citados, por id, só da empresa. `ativo` false: a regra não é usada */
export async function nomesDosCadastros(empresaId: string, regras: { tipo: string; valor: string; clienteId: string | null }[], banco: Banco = prisma) {
  const ids = (tipo: TipoMemoria) => [...new Set(regras.filter((r) => r.tipo === tipo).map((r) => r.valor))];
  const clientes = [...new Set([...ids("cliente"), ...regras.flatMap((r) => (r.clienteId ? [r.clienteId] : []))])];
  const [cs, ps, es] = await Promise.all([
    clientes.length ? banco.cliente.findMany({ where: { empresaId, id: { in: clientes } }, select: { id: true, nome: true, nomeFantasia: true, ativo: true } }) : [],
    ids("produto").length ? banco.produto.findMany({ where: { empresaId, id: { in: ids("produto") } }, select: { id: true, nome: true, ativo: true } }) : [],
    ids("equipe").length ? banco.equipe.findMany({ where: { empresaId, id: { in: ids("equipe") } }, select: { id: true, nome: true, status: true } }) : [],
  ]);
  return {
    cliente: new Map(cs.map((c) => [c.id, { nome: c.nomeFantasia || c.nome, ativo: c.ativo }])),
    produto: new Map(ps.map((p) => [p.id, { nome: p.nome, ativo: p.ativo }])),
    equipe: new Map(es.map((e) => [e.id, { nome: rotuloEquipe(e.nome), ativo: e.status === "ATIVA" }])),
  };
}
type Nomes = Awaited<ReturnType<typeof nomesDosCadastros>>;
export const cadastroDoValor = (n: Nomes, tipo: TipoMemoria, valor: string) => (tipo === "cliente" || tipo === "produto" || tipo === "equipe" ? n[tipo].get(valor) ?? null : { nome: null, ativo: true });

/** O valor serve? O formato e, quando é cadastro, se existe ativo na empresa. Devolve o nome dele */
export async function conferirValor(empresaId: string, tipo: TipoMemoria, valor: unknown, banco: Banco = prisma): Promise<{ ok: true; valor: string; nome: string | null } | { ok: false; erro: string }> {
  if (!formatoDoValor(tipo, valor)) return { ok: false, erro: "Valor inválido. Escolha de novo." };
  const c = cadastroDoValor(await nomesDosCadastros(empresaId, [{ tipo, valor, clienteId: null }], banco), tipo, valor);
  return c?.ativo ? { ok: true, valor, nome: c.nome } : { ok: false, erro: "Cadastro inativo ou não encontrado. Escolha outro." };
}

/* ───────── a tela ───────── */

export interface LinhaMemoria {
  id: string; tipo: TipoMemoria; rotulo: string;
  /** "marlene", Santa Clara ou Todos os clientes */
  quando: string; dito: string | null;
  usa: string; valor: string; onde: string;
  situacao: SituacaoMemoria;
  /** O cadastro foi inativado ou excluído: a regra não é usada */
  parada: boolean;
  por: string; em: string;
  usos: number; ultimoUso: { em: string; rotulo: string | null; href: string | null } | null;
}

/** Todas as regras da empresa: cada uma nasce de uma resposta, então são poucas. A tela pagina */
export async function listarMemoria(empresaId: string): Promise<{ linhas: LinhaMemoria[]; semTabela: boolean }> {
  const regras = await comMemoria(() => prisma.iaMemoria.findMany({ where: { empresaId }, orderBy: [{ confirmadoEm: "desc" }, { id: "asc" }] }), null);
  if (!regras) return { linhas: [], semTabela: true };
  const [nomes, pessoas] = await Promise.all([
    nomesDosCadastros(empresaId, regras),
    prisma.usuario.findMany({ where: { empresaId, id: { in: [...new Set(regras.map((r) => r.confirmadoPor))] } }, select: { id: true, nome: true } }),
  ]);
  const pessoa = new Map(pessoas.map((p) => [p.id, p.nome]));
  return {
    semTabela: false,
    linhas: regras.map((r) => {
      const tipo = r.tipo as TipoMemoria, alvo = cadastroDoValor(nomes, tipo, r.valor), dono = r.clienteId ? nomes.cliente.get(r.clienteId) ?? null : null;
      const semDono = !ehApelido(tipo) && r.gatilho !== TODOS && !dono?.ativo;
      return {
        id: r.id, tipo, rotulo: ROTULO_MEMORIA[tipo], dito: r.dito,
        quando: ehApelido(tipo) ? `"${r.dito ?? r.gatilho}"` : r.gatilho === TODOS ? "Todos os clientes" : dono?.nome ?? "Cliente excluído",
        usa: alvo ? textoDoValor(tipo, r.valor, alvo.nome) : "Cadastro excluído", valor: r.valor, onde: ONDE_MEMORIA[tipo],
        situacao: r.situacao as SituacaoMemoria, parada: !alvo?.ativo || semDono,
        por: pessoa.get(r.confirmadoPor) ?? "Usuário excluído", em: r.confirmadoEm.toISOString(),
        usos: r.usos, ultimoUso: r.ultimoUsoEm ? { em: r.ultimoUsoEm.toISOString(), rotulo: r.ultimoUsoRotulo, href: r.ultimoUsoHref } : null,
      };
    }),
  };
}

const frase = (l: { tipo: TipoMemoria; dito?: string | null; gatilho: string }, usa: string, cliente?: string | null) =>
  `${ROTULO_MEMORIA[l.tipo]}: ${ehApelido(l.tipo) ? `"${l.dito ?? l.gatilho}"` : l.gatilho === TODOS ? "todos os clientes" : cliente ?? "cliente"} usa ${usa}`;

/** A linha da auditoria, na mesma transação da mudança */
const registrar = (tx: Banco, a: AutorMemoria, o: string, texto: string, id: string) =>
  tx.iaUso.create({ data: { empresaId: a.empresaId, usuarioId: a.usuarioId, modelo: "config", origem: ORIGEM_MEMORIA, pergunta: `Regra ${o}. ${texto}`.slice(0, 300), ferramentas: [`memoria:${o}`, `regra:${id}`] } });

/** Uma mudança por vez em cada empresa: duas pessoas não criam duas regras ativas para o mesmo nome */
const travar = (tx: Banco, empresaId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`frivo-ia-memoria:${empresaId}`}))`;

export type ResultadoMemoria = { ok: true; id: string } | { ok: false; erro: string; status: number };
const SEM_SQL: ResultadoMemoria = { ok: false, erro: "A memória da empresa ainda não está disponível. Fale com o suporte do Frivo.", status: 503 };
const NAO_ACHOU: ResultadoMemoria = { ok: false, erro: "Regra não encontrada. Atualize a página.", status: 404 };

/**
 * Grava a resposta (Sim ou Não) ou a regra pela tela. A ativa do mesmo nome ou cliente é trocada: vale uma só.
 * Quem chama já conferiu a permissão.
 */
export async function gravarRegra(a: AutorMemoria, r: { tipo: TipoMemoria; gatilho: string; dito?: string | null; clienteId?: string | null; valor: string; situacao: SituacaoMemoria }): Promise<ResultadoMemoria> {
  return comMemoria<ResultadoMemoria>(() => prisma.$transaction(async (tx) => {
    await travar(tx, a.empresaId);
    const v = await conferirValor(a.empresaId, r.tipo, r.valor, tx);
    if (!v.ok) return { ok: false, erro: v.erro, status: 409 };
    const cliente = r.clienteId ? (await nomesDosCadastros(a.empresaId, [{ tipo: "cliente", valor: r.clienteId, clienteId: null }], tx)).cliente.get(r.clienteId) : null;
    if (r.clienteId && !cliente?.ativo) return { ok: false, erro: "Cliente inativo ou não encontrado.", status: 409 };
    const chave = { empresaId: a.empresaId, tipo: r.tipo, gatilho: r.gatilho };
    // Sim troca a ativa e apaga a recusa igual; Não só guarda a recusa daquele valor
    await tx.iaMemoria.deleteMany({ where: r.situacao === "ATIVA" ? { ...chave, OR: [{ situacao: "ATIVA" }, { valor: r.valor }] } : { ...chave, situacao: "RECUSADA", valor: r.valor } });
    const { id } = await tx.iaMemoria.create({
      data: { ...chave, dito: r.dito ?? null, clienteId: r.clienteId ?? null, valor: r.valor, situacao: r.situacao, confirmadoPor: a.usuarioId, confirmadoEm: new Date() }, select: { id: true },
    });
    await registrar(tx, a, r.situacao === "ATIVA" ? "confirmada" : "recusada", frase(r, textoDoValor(r.tipo, r.valor, v.nome), cliente?.nome), id);
    return { ok: true, id };
  }), SEM_SQL);
}

/** Editar na tela: o valor e, no nome aprendido, o nome dito. Com `usar`, a recusada passa a valer. Quem salva passa a ser quem confirmou */
export async function editarRegra(a: AutorMemoria, id: string, m: { valor?: string; dito?: string; usar?: boolean }): Promise<ResultadoMemoria> {
  return comMemoria<ResultadoMemoria>(() => prisma.$transaction(async (tx) => {
    await travar(tx, a.empresaId);
    const atual = await tx.iaMemoria.findFirst({ where: { id, empresaId: a.empresaId } });
    if (!atual) return NAO_ACHOU;
    const tipo = atual.tipo as TipoMemoria, apelido = ehApelido(tipo);
    const dito = apelido ? (m.dito ?? atual.dito ?? atual.gatilho).trim() : null;
    if (apelido && !nomeQuePodeAprender(dito)) return { ok: false, erro: "Informe um nome com letras, sem documento, conta nem senha.", status: 400 };
    const gatilho = apelido ? gatilhoDoNome(dito!) : atual.gatilho;
    const v = await conferirValor(a.empresaId, tipo, m.valor ?? atual.valor, tx);
    if (!v.ok) return { ok: false, erro: v.erro, status: 400 };
    const situacao: SituacaoMemoria = m.usar ? "ATIVA" : atual.situacao as SituacaoMemoria;
    if (situacao === "ATIVA" && await tx.iaMemoria.findFirst({ where: { empresaId: a.empresaId, tipo, gatilho, situacao: "ATIVA", id: { not: id } }, select: { id: true } })) {
      return { ok: false, erro: apelido ? `Já existe regra para "${dito}". Edite ou exclua a outra.` : "Já existe regra ativa para este caso. Edite ou exclua a outra.", status: 409 };
    }
    const mudou = v.valor !== atual.valor || gatilho !== atual.gatilho || situacao !== atual.situacao;
    await tx.iaMemoria.update({
      where: { id }, data: { valor: v.valor, dito, gatilho, situacao, ...(mudou && { confirmadoPor: a.usuarioId, confirmadoEm: new Date(), usos: 0, ultimoUsoEm: null, ultimoUsoRotulo: null, ultimoUsoHref: null }) },
    });
    const cliente = atual.clienteId ? (await nomesDosCadastros(a.empresaId, [{ tipo: "cliente", valor: atual.clienteId, clienteId: null }], tx)).cliente.get(atual.clienteId)?.nome : null;
    if (mudou) await registrar(tx, a, m.usar ? "confirmada" : "editada", frase({ tipo, dito, gatilho }, textoDoValor(tipo, v.valor, v.nome), cliente), id);
    return { ok: true, id };
  }), SEM_SQL);
}

/** Excluir apaga a regra e as correções que levaram a ela: para voltar a perguntar, são outras três */
export async function excluirRegra(a: AutorMemoria, id: string): Promise<ResultadoMemoria> {
  return comMemoria<ResultadoMemoria>(() => prisma.$transaction(async (tx) => {
    await travar(tx, a.empresaId);
    const r = await tx.iaMemoria.findFirst({ where: { id, empresaId: a.empresaId } });
    if (!r) return NAO_ACHOU;
    const tipo = r.tipo as TipoMemoria, nomes = await nomesDosCadastros(a.empresaId, [r], tx);
    await tx.iaMemoria.delete({ where: { id } });
    await tx.iaMemoriaCorrecao.deleteMany({ where: { empresaId: a.empresaId, tipo, ...(r.gatilho !== TODOS && { gatilho: r.gatilho }) } });
    await registrar(tx, a, "excluída", frase({ tipo, dito: r.dito, gatilho: r.gatilho }, textoDoValor(tipo, r.valor, cadastroDoValor(nomes, tipo, r.valor)?.nome) || "cadastro excluído", r.clienteId ? nomes.cliente.get(r.clienteId)?.nome : null), id);
    return { ok: true, id };
  }), SEM_SQL);
}

/** Para quem monta a regra por cliente */
export const gatilhoDe = (clienteId: string | null) => (clienteId ? doClienteId(clienteId) : TODOS);
