/** O que a prévia de contratos e de PMOC lê para achar o plano fora do contrato (a conferência é lib/importacao/locais-fora) */
import { prisma } from "@/lib/prisma";
import { planoEmDia } from "@/lib/contratos/locais-fora-server";
import type { CoberturaDoCliente, LocaisComPlano } from "@/lib/importacao/locais-fora";

export async function mapasDosLocaisFora(empresaId: string, entidade: "contratos" | "pmocs", nomes: Map<string, string>): Promise<Record<string, Map<string, string>>> {
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: { notIn: ["ENCERRADO", "CANCELADO"] }, tipo: { notIn: ["INSTALACAO", "LOCACAO"] } }, orderBy: { numero: "asc" },
    select: { clienteId: true, numero: true, unidades: { select: { unidadeId: true } } },
  });
  const cobertura = new Map<string, CoberturaDoCliente>(), clienteTodo = new Set<string>();
  for (const c of contratos) {
    if (!c.unidades.length) { clienteTodo.add(c.clienteId); continue; }
    const j = cobertura.get(c.clienteId) ?? { numeros: [], locais: [] };
    j.numeros.push(c.numero); j.locais.push(...c.unidades.map((u) => u.unidadeId));
    cobertura.set(c.clienteId, j);
  }
  if (entidade === "pmocs") return { contratosDoCliente: new Map([...cobertura].filter(([id]) => !clienteTodo.has(id)).map(([id, c]) => [id, JSON.stringify(c)])) };

  // O plano já ligado a um contrato em vigor é conferido na ficha dele: a planilha não muda esse contrato
  const planos = await prisma.pmoc.findMany({
    where: { empresaId, ...planoEmDia(), OR: [{ contratoId: null }, { contrato: { status: { in: ["ENCERRADO", "CANCELADO"] } } }] },
    select: { clienteId: true, unidadeId: true },
  });
  const comPlano = new Map<string, Map<string, string>>();
  for (const p of planos) {
    const nome = nomes.get(p.unidadeId);
    if (!nome || clienteTodo.has(p.clienteId) || cobertura.get(p.clienteId)?.locais.includes(p.unidadeId)) continue;
    comPlano.set(p.clienteId, (comPlano.get(p.clienteId) ?? new Map()).set(p.unidadeId, nome));
  }
  return {
    locaisComPlano: new Map([...comPlano].map(([id, l]) => [id, JSON.stringify([...l].map(([uid, nome]) => ({ id: uid, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })) satisfies LocaisComPlano)])),
  };
}
