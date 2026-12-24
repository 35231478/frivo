import type { Prisma } from "@prisma/client";
import { mesmoNome } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import type { DefCadastro, EntidadeCadastro } from "@/lib/cadastros/registro";

type Tx = Prisma.TransactionClient;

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
export async function erroNomeRepetido(def: DefCadastro, empresaId: string, dados: Record<string, unknown>, existente?: Record<string, unknown>, db: Tx | typeof prisma = prisma): Promise<string | null> {
  const regra = NOME_UNICO[def.entidade];
  if (!regra) return null;
  const { escopo } = regra;
  const nome = String(dados.nome ?? existente?.nome ?? "").trim();
  const valorEscopo = escopo ? dados[escopo] ?? existente?.[escopo] : undefined;
  if (existente && nome === String(existente.nome).trim() && (!escopo || valorEscopo === existente[escopo])) return null;
  const outro = await (db as unknown as Record<string, Leitor>)[def.modelo].findFirst({
    where: { empresaId, ...(await mesmoNome(def.modelo, empresaId, nome, db)), ...(escopo && { [escopo]: valorEscopo }), ...(existente && { id: { not: existente.id } }) },
    select: { nome: true, ativo: true },
  });
  if (!outro) return null;
  const o = def.feminino ? "a" : "o";
  return `Já existe ${o} ${def.singular} “${outro.nome}”${outro.ativo ? "" : ` (inativ${o}: reative-${o})`}.`;
}

/** O nome apareceu entre a conferência e a gravação (lib/cadastros/servidor devolve 409 no campo Nome) */
export class ErroNomeRepetido extends Error {}

/**
 * Dois envios juntos do mesmo nome (clique duplo, duas abas) passavam os dois na conferência e o cadastro saía repetido:
 * a tabela não tem índice único. Aqui a empresa grava um por vez em cada cadastro, e a conferência é refeita na vez dele.
 * `criar` e `conferir` usam o `tx` recebido.
 */
export function criarUmPorVez<T>(entidade: EntidadeCadastro, empresaId: string, conferir: (tx: Tx) => Promise<string | null>, criar: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cadastro-nome:${entidade}:${empresaId}`}))`;
    const repetido = await conferir(tx);
    if (repetido) throw new ErroNomeRepetido(repetido);
    return criar(tx);
  }, { timeout: 20_000, maxWait: 10_000 });
}
