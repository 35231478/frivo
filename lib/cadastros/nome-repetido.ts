import { mesmoNome } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import type { DefCadastro, EntidadeCadastro } from "@/lib/cadastros/registro";

/**
 * Nome repetido nas listas de escolha: dois "Instalador" na mesma lista não dá para distinguir. Igual sem diferença de
 * maiúsculas nem de acento, ativo ou inativo, como já era em centros de custo e contas. `escopo`: o que também precisa ser igual
 * (o motivo de urgência pode ter o mesmo nome em Urgente e em Crítico).
 * De fora: produto, serviço e fornecedor (o código e o documento identificam), regra fiscal, e quem já confere em especificos.ts.
 */
const NOME_UNICO: Partial<Record<EntidadeCadastro, { escopo?: string }>> = {
  cargos: {}, "perfis-acesso": {}, "modelos-encargos": {}, "tabelas-preco": {}, "termos-referencia": {}, "modelos-prazo": {},
  "tipos-os": {}, "tipos-problema": {}, "motivos-pausa": {}, marcas: {}, "motivos-urgencia": { escopo: "nivel" }, "modelos-documento": {},
};
type Leitor = { findFirst: (a: object) => Promise<{ nome: string; ativo: boolean } | null> };

/** A mensagem do nome repetido, ou null. Na edição, só confere quando o nome (ou o escopo) muda */
export async function erroNomeRepetido(def: DefCadastro, empresaId: string, dados: Record<string, unknown>, existente?: Record<string, unknown>): Promise<string | null> {
  const regra = NOME_UNICO[def.entidade];
  if (!regra) return null;
  const { escopo } = regra;
  const nome = String(dados.nome ?? existente?.nome ?? "").trim();
  const valorEscopo = escopo ? dados[escopo] ?? existente?.[escopo] : undefined;
  if (existente && nome === String(existente.nome).trim() && (!escopo || valorEscopo === existente[escopo])) return null;
  const outro = await (prisma as unknown as Record<string, Leitor>)[def.modelo].findFirst({
    where: { empresaId, ...(await mesmoNome(def.modelo, empresaId, nome)), ...(escopo && { [escopo]: valorEscopo }), ...(existente && { id: { not: existente.id } }) },
    select: { nome: true, ativo: true },
  });
  if (!outro) return null;
  const o = def.feminino ? "a" : "o";
  return `Já existe ${o} ${def.singular} “${outro.nome}”${outro.ativo ? "" : ` (inativ${o}: reative-${o})`}.`;
}
