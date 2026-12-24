/**
 * Os MARCADORES do cliente (as etiquetas do cliente no Field): a mesma lista da OS e do orçamento (os_marcadores,
 * Configurações › Marcadores). Não confundir com o tipo do cadastro (Cliente e Fornecedor). A empresa vem da sessão.
 */
import { prisma } from "@/lib/prisma";
import { registrarAlteracaoCliente, type QuemAlterou } from "@/lib/clientes/alteracoes-server";

const SELECT = { id: true, nome: true, cor: true } as const;
export interface MarcadorDoCliente { id: string; nome: string; cor: string }

/** As opções do filtro da lista: os ativos e os desativados ainda em uso em algum cadastro */
export async function marcadoresDoFiltro(empresaId: string) {
  const l = await prisma.osMarcador.findMany({ where: { empresaId, OR: [{ ativo: true }, { vinculosCliente: { some: {} } }, { vinculosFornecedor: { some: {} } }] }, select: SELECT, orderBy: { nome: "asc" } });
  return l.map((m) => ({ value: m.id, label: m.nome, cor: m.cor }));
}

/** Os escolhidos num cadastro novo: só os ativos da empresa (null = algum não é). Os que já estão no fornecedor continuam aceitos mesmo desativados */
export async function marcadoresValidos(empresaId: string, pedidos: unknown, fornecedorId?: string | null): Promise<string[] | null> {
  if (pedidos === undefined || pedidos === null) return [];
  if (!Array.isArray(pedidos) || pedidos.length > 50 || pedidos.some((x) => typeof x !== "string" || !x)) return null;
  const ids = [...new Set(pedidos as string[])];
  if (!ids.length) return [];
  return (await prisma.osMarcador.count({ where: { empresaId, id: { in: ids }, OR: [{ ativo: true }, ...(fornecedorId ? [{ vinculosFornecedor: { some: { fornecedorId } } }] : [])] } })) === ids.length ? ids : null;
}

type Resultado = { ok: true; marcadores: MarcadorDoCliente[] } | { ok: false; status: number; erro: string };

/** Troca a lista inteira do cliente. O que já estava continua aceito mesmo desativado; o antes e o depois vão ao Histórico */
export async function definirMarcadoresDoCliente(clienteId: string, pedidos: string[], quem: QuemAlterou): Promise<Resultado> {
  const { empresaId } = quem;
  const c = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { marcadores: { select: { marcador: { select: SELECT } }, orderBy: { criadoEm: "asc" } } } });
  if (!c) return { ok: false, status: 404, erro: "Cliente não encontrado. Atualize a página." };
  const ids = [...new Set(pedidos)];
  const antes = c.marcadores.map((v) => v.marcador);
  const validos = await prisma.osMarcador.findMany({ where: { empresaId, id: { in: ids }, OR: [{ ativo: true }, { id: { in: antes.map((m) => m.id) } }] }, select: SELECT });
  if (validos.length !== ids.length) return { ok: false, status: 400, erro: "Marcador inválido. Escolha outro." };
  const depois = ids.map((id) => validos.find((v) => v.id === id)!);
  const sai = antes.filter((m) => !ids.includes(m.id)).map((m) => m.id);
  const entra = ids.filter((id) => !antes.some((a) => a.id === id));
  if (sai.length || entra.length) {
    await prisma.$transaction(async (tx) => {
      if (sai.length) await tx.clienteMarcadorVinculo.deleteMany({ where: { clienteId, marcadorId: { in: sai } } });
      if (entra.length) await tx.clienteMarcadorVinculo.createMany({ data: entra.map((marcadorId) => ({ clienteId, marcadorId, empresaId })), skipDuplicates: true });
      await registrarAlteracaoCliente(tx, clienteId, "ATUALIZADO", quem, { marcadores: antes.map((m) => m.nome) }, { marcadores: depois.map((m) => m.nome) });
    });
  }
  return { ok: true, marcadores: depois };
}
