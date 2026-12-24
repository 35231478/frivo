import { prisma } from "@/lib/prisma";
import type { Ator } from "@/lib/cadastros/especificos";
import { CADASTROS } from "@/lib/cadastros/registro";
import { editarCadastro } from "@/lib/cadastros/servidor";
import { SELECT_REGRA_SERVICO } from "@/lib/fiscal/iss-municipio";

/**
 * Replicar impostos, como no Conta Azul: leva os dados fiscais de um serviço (códigos, tributação, ISS, retenções e
 * IBS/CBS) para outros, com as cidades de regra própria: a cidade que o destino já tem recebe a regra da origem, e a que
 * só ele tem fica. A discriminação padrão é o texto de cada serviço e fica como está. Cada destino passa pela mesma edição da tela (permissão, validação e trilha).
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
  const cidades = await prisma.servicoMunicipio.findMany({ where: { servicoId: origemId, empresaId: ator.empresaId }, select: SELECT_REGRA_SERVICO });
  let alterados = 0;
  const falhas: { nome: string; erro: string }[] = [];
  for (const d of destinos) {
    const r = await editarCadastro(CADASTROS.servicos, ator, d.id, dados);
    if (!r.ok) { falhas.push({ nome: d.nome, erro: r.erro }); continue; }
    if (cidades.length) {
      await prisma.$transaction(cidades.map(({ id: _id, ...regra }) => prisma.servicoMunicipio.upsert({
        where: { servicoId_chave: { servicoId: d.id, chave: regra.chave } }, update: regra, create: { ...regra, empresaId: ator.empresaId, servicoId: d.id },
      })));
    }
    alterados++;
  }
  return { ok: true, alterados, falhas };
}
