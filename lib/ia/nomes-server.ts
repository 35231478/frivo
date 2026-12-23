/**
 * Frivo IA, Fase 7 — a busca de cliente e de técnico que as ferramentas usam. Primeiro o de sempre (o nome contém o
 * termo, sem diferença de maiúscula; o documento só pelos dígitos); se nada bater, a busca tolerante de lib/ia/entender
 * (sem acento, com um erro de digitação, nome parecido) sobre os nomes da empresa. Sempre na empresa da sessão.
 * A busca tolerante nunca escolhe sozinha entre parecidos: devolve todos os empatados e a ferramenta pede para escolher.
 */
import { prisma } from "@/lib/prisma";
import { falaNoNome, melhores, nomesCitados, normalizarFala } from "@/lib/ia/entender";

/** Quantos nomes a busca tolerante olha (os mais recentes); acima disso vale só a busca direta */
const MAX_NOMES = 5000;

export interface ClienteAchado { id: string; nome: string; nomeFantasia: string | null; cpfCnpj?: string | null }

export async function acharClientesIA(termo: string, empresaId: string, o: { take?: number; ativos?: boolean; /** Só quem já tem o tipo Cliente */ soClientes?: boolean } = {}): Promise<ClienteAchado[]> {
  const take = o.take ?? 6;
  const base = { empresaId, ...(o.ativos && { ativo: true }), ...(o.soClientes && { perfilCliente: true }) };
  const digitos = termo.replace(/\D/g, "");
  const select = { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } as const;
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
  if (diretos.length) return diretos;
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
