/**
 * Frivo IA, Fase 7 — a busca de cliente e de técnico que as ferramentas usam. Primeiro o de sempre (o nome contém o
 * termo, sem diferença de maiúscula; o documento só pelos dígitos); se nada bater, a busca tolerante de lib/ia/entender
 * (sem acento, com um erro de digitação, nome parecido) sobre os nomes da empresa. Sempre na empresa da sessão.
 * A busca tolerante nunca escolhe sozinha entre parecidos: devolve todos os empatados e a ferramenta pede para escolher.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { MemoriaDoPedido } from "@/lib/ia/base";
import { anotarNome, regraDoNome } from "@/lib/ia/memoria-uso";
import { falaNoNome, melhores, nomesCitados, normalizarFala, semAcento } from "@/lib/ia/entender";

/** Quantos nomes a busca tolerante olha (os mais recentes); acima disso vale só a busca direta */
const MAX_NOMES = 5000;

export interface ClienteAchado { id: string; nome: string; nomeFantasia: string | null; cpfCnpj?: string | null; cidade?: string | null }

/** O que separa dois cadastros com o mesmo nome no rótulo da opção: "Padaria São João · Campinas" */
const SEPARADOR = " · ";
const igual = (a: string | null | undefined, b: string) => !!a && semAcento(a.trim().toLowerCase()) === semAcento(b.trim().toLowerCase());
const nomeDe = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia || c.nome;

/** O rótulo de cada opção: o nome; repetido, com a cidade; sem ela, com o fim do documento; por último, a ordem */
export function rotulosDosClientes(l: ClienteAchado[]): string[] {
  const nomes = l.map(nomeDe);
  const repete = (r: string[], i: number) => r.filter((x) => igual(x, r[i])).length > 1;
  const comCidade = l.map((c, i) => (repete(nomes, i) && c.cidade ? `${nomes[i]}${SEPARADOR}${c.cidade}` : nomes[i]));
  return comCidade.map((r, i) => {
    if (!repete(comCidade, i)) return r;
    const doc = (l[i].cpfCnpj ?? "").replace(/\D/g, "").slice(-6);
    return doc ? `${nomes[i]}${SEPARADOR}documento final ${doc}` : `${nomes[i]}${SEPARADOR}cadastro ${l.slice(0, i + 1).filter((_, k) => igual(comCidade[k], r)).length}`;
  });
}

export async function acharClientesIA(dito: string, empresaId: string, o: { take?: number; ativos?: boolean; /** Só quem já tem o tipo Cliente */ soClientes?: boolean; /** Onde anotar o nome aprendido que valeu */ memoria?: MemoriaDoPedido; /** Os que a pessoa pode ver (clientesVisiveis) */ visiveis?: Prisma.ClienteWhereInput; /** Traz também os parecidos quando um é igual (aviso de cadastro repetido) */ todos?: boolean } = {}): Promise<ClienteAchado[]> {
  // o tipo entre parênteses é do rótulo da opção ("Bom Preço (Cliente)"), não do nome
  const termo = dito.replace(/ \((?:Cliente|Fornecedor)[^)]*\)$/, "");
  // A opção escolhida ("Padaria São João · Campinas"): o cadastro daquele rótulo
  if (termo.includes(SEPARADOR)) {
    const mesmos = await acharClientesIA(termo.slice(0, termo.lastIndexOf(SEPARADOR)), empresaId, { ...o, take: 20, todos: true });
    const i = rotulosDosClientes(mesmos).findIndex((r) => igual(r, termo));
    if (i >= 0) return [mesmos[i]];
  }
  const take = o.take ?? 6;
  const base = { ...o.visiveis, empresaId, ...(o.ativos && { ativo: true }), ...(o.soClientes && { perfilCliente: true }) };
  const digitos = termo.replace(/\D/g, "");
  const select = { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, cidade: true } as const;
  const diretos = await prisma.cliente.findMany({
    where: {
      ...base,
      OR: [
        { nome: { contains: termo.trim(), mode: "insensitive" } },
        { nomeFantasia: { contains: termo.trim(), mode: "insensitive" } },
        { cpfCnpj: { contains: termo.trim() } },
        ...(digitos.length >= 8 ? [{ cpfCnpj: { contains: digitos } }] : []),
      ],
    },
    take, orderBy: { nome: "asc" }, select,
  });
  const iguais = diretos.filter((c) => igual(c.nome, termo) || igual(c.nomeFantasia, termo));
  // Memória da empresa: o outro nome do cliente. O nome igual ao do cadastro ganha; o cliente fora do alcance da pessoa continua fora
  const regra = iguais.length || o.todos ? null : await regraDoNome(empresaId, "cliente", termo);
  const doNome = regra && diretos.length === take ? await prisma.cliente.findFirst({ where: { ...base, OR: [{ nome: { equals: termo.trim(), mode: "insensitive" } }, { nomeFantasia: { equals: termo.trim(), mode: "insensitive" } }] }, select }) : null;
  if (doNome) return [doNome];
  const aprendido = regra && await prisma.cliente.findFirst({ where: { AND: [base, { id: regra.valor, ativo: true }] }, select });
  if (regra && aprendido) { anotarNome(o.memoria, "cliente", regra, nomeDe(aprendido)); return [aprendido]; }
  if (diretos.length) {
    // um só com o nome igual vale por ele, não pelos que só contêm o nome
    return !o.todos && iguais.length ? iguais : diretos;
  }
  const todos = await prisma.cliente.findMany({ where: base, take: MAX_NOMES, orderBy: { atualizadoEm: "desc" }, select });
  const parecidos = melhores(nomesCitados(normalizarFala(termo), todos.map((c) => ({ ...c, nomes: [c.nomeFantasia, c.nome] })))).map(({ item: { nomes: _n, ...c } }) => c);
  // Escrito como se fala: "bom presso" é o Bom Preço (todas as palavras ditas têm de estar no nome)
  return (parecidos.length ? parecidos : todos.filter((c) => [c.nomeFantasia, c.nome].some((n) => !!n && falaNoNome(termo, n)))).slice(0, take);
}

/** A ordem dos nomes é a do JavaScript: a do banco muda com a instalação (há as que ignoram o espaço, e Rafaela vem antes de Rafael Lima) */
export const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");

export async function acharTecnicosIA(termo: string, empresaId: string, o: { take?: number; ativos?: boolean } = {}) {
  const take = o.take ?? 6;
  const base = { empresaId, ...(o.ativos && { ativo: true }) };
  const diretos = await prisma.tecnico.findMany({
    where: { ...base, nome: { contains: termo.trim(), mode: "insensitive" } }, select: { id: true, nome: true },
  });
  if (diretos.length) return diretos.sort(porNome).slice(0, take);
  const todos = (await prisma.tecnico.findMany({ where: base, take: MAX_NOMES, orderBy: { nome: "asc" }, select: { id: true, nome: true } })).sort(porNome);
  return melhores(nomesCitados(normalizarFala(termo), todos.map((x) => ({ ...x, nomes: [x.nome] })), { pessoa: true }))
    .slice(0, take)
    .map(({ item: { nomes: _n, ...x } }) => x);
}

export interface NomeRepetido { encontrado: false; escolher: "cliente" | "técnico"; opcoes: string[]; mensagem: string }

/**
 * Antes de qualquer consulta que recebe um nome: mais de um cadastro vira pergunta com as opções, nunca a soma dos
 * dois. Um só (ou nenhum): null, e a ferramenta segue.
 */
export async function nomeRepetido(entrada: Record<string, unknown>, empresaId: string, visiveis: Prisma.ClienteWhereInput = {}): Promise<NomeRepetido | null> {
  if (typeof entrada.cliente === "string" && entrada.cliente.trim()) {
    const l = await acharClientesIA(entrada.cliente, empresaId, { visiveis });
    if (l.length > 1) {
      return { encontrado: false, escolher: "cliente", opcoes: rotulosDosClientes(l), mensagem: "Há mais de um cliente com esse nome. Pergunte qual." };
    }
  }
  if (typeof entrada.tecnico === "string" && entrada.tecnico.trim()) {
    const dito = entrada.tecnico, l = await acharTecnicosIA(dito, empresaId);
    if (l.length > 1 && l.filter((x) => igual(x.nome, dito)).length !== 1) {
      return { encontrado: false, escolher: "técnico", opcoes: l.map((x) => x.nome), mensagem: "Há mais de um técnico com esse nome. Pergunte qual." };
    }
  }
  return null;
}
