import { prisma } from "@/lib/prisma";
import type { Ator } from "@/lib/cadastros/especificos";
import { CADASTROS } from "@/lib/cadastros/registro";
import { editarCadastro } from "@/lib/cadastros/servidor";

/**
 * Replicar impostos, como no Conta Azul: leva os dados fiscais de um serviço (códigos, tributação, ISS, retenções e
 * IBS/CBS) para outros. A discriminação padrão é o texto de cada serviço e as exceções de ISS por município são cadastro
 * próprio: as duas ficam como estão. Cada destino passa pela mesma edição da tela (permissão, validação e trilha).
 */
export const MAX_REPLICAR = 500;
export const CAMPOS_REPLICADOS = CADASTROS.servicos.campos.filter((c) => c.permissao?.[0] === "financeiro" && c.permissao[1] === "fiscal" && c.key !== "discriminacaoPadrao").map((c) => c.key);

export type ResultadoReplicar = { ok: true; alterados: number; falhas: { nome: string; erro: string }[] } | { ok: false; status: number; erro: string };

export async function replicarImpostos(ator: Ator, origemId: string, ids: string[]): Promise<ResultadoReplicar> {
  const origem = await prisma.servico.findFirst({ where: { id: origemId, empresaId: ator.empresaId } }) as Record<string, unknown> | null;
  if (!origem) return { ok: false, status: 404, erro: "Serviço não encontrado. Atualize a página." };
  const destinos = await prisma.servico.findMany({ where: { id: { in: ids, not: origemId }, empresaId: ator.empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
  if (!destinos.length) return { ok: false, status: 400, erro: "Escolha ao menos um serviço." };
  // Decimal do banco → número, que é o que a edição valida
  const dados = Object.fromEntries(CAMPOS_REPLICADOS.map((k) => {
    const v = origem[k];
    return [k, v != null && typeof v === "object" ? Number(v) : v ?? null];
  }));
  let alterados = 0;
  const falhas: { nome: string; erro: string }[] = [];
  for (const d of destinos) {
    const r = await editarCadastro(CADASTROS.servicos, ator, d.id, dados);
    if (r.ok) alterados++; else falhas.push({ nome: d.nome, erro: r.erro });
  }
  return { ok: true, alterados, falhas };
}
