import { prisma } from "@/lib/prisma";
import { mesmoLugar, nomeAutomatico } from "@/lib/clientes/locais-em-dobro";
import { resumoDasLinhas, type Analise } from "@/lib/importacao/motor";
import type { EntidadeImportacao } from "@/lib/importacao/entidades";

/** O que a prévia diz na linha */
export const MSG_LUGAR_DO_PRINCIPAL = "Mesmo endereço do Principal: fica um local só, com este nome.";

/**
 * Planilha de locais: a linha nova com o endereço do "Principal" (criado com o cliente) ocupa o lugar dele, em vez de
 * virar um segundo local no mesmo endereço. Só o Principal com o nome automático, uma linha por cliente, a primeira.
 */
export async function ocuparPrincipal(entidade: EntidadeImportacao, analise: Analise, empresaId: string): Promise<Analise> {
  if (entidade !== "unidades") return analise;
  const novas = analise.linhas.filter((l) => l.status === "criar" && l.dados?.clienteId);
  if (!novas.length) return analise;
  const clientes = [...new Set(novas.map((l) => String(l.dados!.clienteId)))];
  const principais = await prisma.unidade.findMany({
    where: { empresaId, ativo: true, principal: true, clienteId: { in: clientes } },
    select: { id: true, nome: true, clienteId: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, cep: true },
  });
  // O Principal que a própria planilha já atualiza (pelo nome ou pelo id) continua sendo ele mesmo
  const naPlanilha = new Set(analise.linhas.map((l) => l.existenteId).filter(Boolean));
  const vagos = new Map(principais.filter((p) => nomeAutomatico(p.nome) && !naPlanilha.has(p.id)).map((p) => [p.clienteId, p]));
  let mudou = false;
  for (const l of novas) {
    const clienteId = String(l.dados!.clienteId);
    const p = vagos.get(clienteId);
    if (!p || !mesmoLugar(p, l.dados!)) continue;
    vagos.delete(clienteId);
    // Chave própria: pela chave do nome, a gravação não mudaria o nome (lib/importacao/servidor, gravarDoCliente)
    Object.assign(l, { status: "atualizar" as const, existenteId: p.id, chave: `end:${clienteId}`, muda: MSG_LUGAR_DO_PRINCIPAL });
    mudou = true;
  }
  if (mudou) analise.resumo = resumoDasLinhas(analise.linhas);
  return analise;
}
