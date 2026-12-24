/**
 * ANEXOS EXCLUÍDOS: excluir guarda, recuperar devolve. Um caminho só para os anexos do cliente, do fornecedor, do
 * contrato, do orçamento, da OS, das contas e da compra.
 *
 *  - `excluirAnexo`: numa transação, a linha sai da tabela dela e entra em `anexos_excluidos` com o arquivo (ou a chave).
 *    Dois cliques ao mesmo tempo: só um exclui. Sem a tabela (SQL ainda não aplicado), exclui de vez, como antes;
 *  - `anexosExcluidos` / `recuperarAnexo`: os do dono, dos últimos 30 dias. Volta com o mesmo id, a mesma data e o que
 *    ainda existe (equipamento ou atividade que saiu nesse meio-tempo fica em branco).
 *
 * Quem chama já conferiu a permissão e que o DONO é da empresa; aqui a empresa entra em toda consulta de novo.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DIAS_ANEXO_EXCLUIDO } from "@/lib/anexos";
import type { AnexoExcluidoTela, OrigemAnexo } from "@/lib/anexos-excluidos";

const TABELAS: Record<OrigemAnexo, { modelo: string; dono: string }> = {
  CLIENTE: { modelo: "anexoCliente", dono: "clienteId" },
  FORNECEDOR: { modelo: "fornecedorAnexo", dono: "fornecedorId" },
  UNIDADE: { modelo: "unidadeAnexo", dono: "unidadeId" },
  CONTRATO: { modelo: "anexoContrato", dono: "contratoId" },
  ORCAMENTO: { modelo: "orcamentoAnexo", dono: "orcamentoId" },
  OS: { modelo: "osAnexo", dono: "ordemServicoId" },
  CONTA_PAGAR: { modelo: "contaPagarAnexo", dono: "contaPagarId" },
  CONTA_RECEBER: { modelo: "contaReceberAnexo", dono: "contaReceberId" },
  PEDIDO_COMPRA: { modelo: "pedidoCompraAnexo", dono: "pedidoId" },
};
const DATAS = ["criadoEm", "tiradaEm"];

/** O filtro da linha: o dono e a empresa (a OS não tem a coluna: vale a empresa da ordem) */
export const filtroDoDono = (origem: OrigemAnexo, empresaId: string, donoId: string): Record<string, unknown> => ({
  [TABELAS[origem].dono]: donoId, ...(origem === "OS" ? { ordemServico: { empresaId } } : { empresaId }),
});
export const tabelaDoAnexo = (origem: OrigemAnexo, tx: unknown = prisma) => (tx as any)[TABELAS[origem].modelo];

const semTabela = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2022");
const corte = (agora: Date) => new Date(agora.getTime() - DIAS_ANEXO_EXCLUIDO * 24 * 3600_000);

/** Exclui (guardando por 30 dias). false = não existe, é de outro dono ou de outra empresa, ou outro clique já excluiu */
export async function excluirAnexo(p: { origem: OrigemAnexo; empresaId: string; donoId: string; anexoId: string; usuarioId: string | null; agora?: Date }): Promise<boolean> {
  const where = { id: p.anexoId, ...filtroDoDono(p.origem, p.empresaId, p.donoId) };
  const agora = p.agora ?? new Date();
  try {
    return await prisma.$transaction(async (tx) => {
      const linha = await tabelaDoAnexo(p.origem, tx).findFirst({ where });
      if (!linha || !(await tabelaDoAnexo(p.origem, tx).deleteMany({ where })).count) return false;
      const { id, empresaId: _e, nome, tamanho, conteudo, chaveArquivo, ...dados } = linha;
      await tx.anexoExcluido.create({
        data: {
          id, empresaId: p.empresaId, origem: p.origem, donoId: p.donoId, nome, tipo: p.origem === "ORCAMENTO" ? linha.mime : linha.tipo, tamanho,
          conteudo: conteudo ?? "", chaveArquivo: chaveArquivo ?? null, dados: JSON.parse(JSON.stringify(dados)), excluidoPorId: p.usuarioId, excluidoEm: agora,
        },
      });
      await tx.anexoExcluido.deleteMany({ where: { empresaId: p.empresaId, excluidoEm: { lt: corte(agora) } } });
      return true;
    }, { timeout: 20_000 });
  } catch (e) {
    if (!semTabela(e)) throw e;
    return (await tabelaDoAnexo(p.origem).deleteMany({ where })).count > 0;
  }
}

export async function anexosExcluidos(origem: OrigemAnexo, empresaId: string, donoId: string, agora = new Date()): Promise<AnexoExcluidoTela[]> {
  try {
    const ls = await prisma.anexoExcluido.findMany({
      where: { empresaId, origem, donoId, excluidoEm: { gte: corte(agora) } }, orderBy: { excluidoEm: "desc" },
      select: { id: true, nome: true, tipo: true, tamanho: true, excluidoEm: true, excluidoPor: { select: { nome: true } } },
    });
    return ls.map((l) => ({ id: l.id, nome: l.nome, tipo: l.tipo, tamanho: l.tamanho, excluidoEm: l.excluidoEm.toISOString(), excluidoPor: l.excluidoPor?.nome ?? null }));
  } catch (e) { if (semTabela(e)) return []; throw e; }
}

/** Devolve o anexo ao lugar dele. null = não está entre os excluídos (ou outro clique já recuperou) */
export async function recuperarAnexo(p: { origem: OrigemAnexo; empresaId: string; donoId: string; id: string; agora?: Date }): Promise<{ id: string; nome: string; tipo: string } | null> {
  return prisma.$transaction(async (tx) => {
    const where = { id: p.id, empresaId: p.empresaId, origem: p.origem, donoId: p.donoId, excluidoEm: { gte: corte(p.agora ?? new Date()) } };
    const x = await tx.anexoExcluido.findFirst({ where });
    if (!x || !(await tx.anexoExcluido.deleteMany({ where })).count) return null;
    const dados: Record<string, any> = { ...(x.dados as Record<string, any>) };
    for (const d of DATAS) if (dados[d]) dados[d] = new Date(dados[d]);
    // O que saiu do sistema enquanto o anexo estava excluído fica em branco
    const existe = async (modelo: string, id: string | null | undefined) => (id ? !!(await (tx as any)[modelo].findFirst({ where: { id }, select: { id: true } })) : true);
    for (const [campo, modelo] of [["criadoPorId", "usuario"], ["equipamentoId", "equipamento"], ["atividadeId", "atividadeOs"]] as const) {
      if (dados[campo] && !(await existe(modelo, dados[campo]))) dados[campo] = null;
    }
    // O aparelho reenviou a mesma foto depois da exclusão: o id do aparelho fica com ela
    if (dados.clientId && (await tx.osAnexo.count({ where: { clientId: dados.clientId } }))) dados.clientId = null;
    await tabelaDoAnexo(p.origem, tx).create({
      data: {
        ...dados, id: x.id, nome: x.nome, tamanho: x.tamanho, conteudo: x.conteudo, [TABELAS[p.origem].dono]: p.donoId,
        ...(p.origem !== "OS" && { empresaId: p.empresaId }),
        ...(p.origem !== "CLIENTE" && p.origem !== "CONTRATO" && { chaveArquivo: x.chaveArquivo }),
      },
      select: { id: true },
    });
    return { id: x.id, nome: x.nome, tipo: x.tipo };
  }, { timeout: 20_000 });
}

/**
 * O MESMO arquivo já está neste dono? (o reenvio depois de uma queda, o clique dobrado, o arquivo escolhido de novo).
 * Só compara o conteúdo com quem tem o mesmo tamanho. `onde`: o que mais precisa ser igual (na foto da OS, o
 * equipamento e a legenda: a mesma foto pode valer para dois equipamentos). Devolve o id do que já está.
 */
export async function anexoRepetido(origem: OrigemAnexo, empresaId: string, donoId: string, a: { tamanho: number; conteudo: string; sha256: string }, onde: Record<string, unknown> = {}): Promise<string | null> {
  const temChave = origem !== "CLIENTE" && origem !== "CONTRATO";
  const base = { ...filtroDoDono(origem, empresaId, donoId), tamanho: a.tamanho, ...onde };
  const candidatos: { id: string; sha256?: string | null }[] = await tabelaDoAnexo(origem).findMany({ where: base, select: { id: true, ...(temChave && { sha256: true }) } });
  if (!candidatos?.length) return null;
  const pelaChave = candidatos.find((c) => c.sha256 && c.sha256 === a.sha256);
  if (pelaChave) return pelaChave.id;
  return (await tabelaDoAnexo(origem).findFirst({ where: { ...base, conteudo: a.conteudo }, select: { id: true } }))?.id ?? null;
}

/**
 * O cadastro saiu de vez: os anexos excluídos dele, que ainda poderiam ser recuperados, saem junto (não há mais ficha
 * para onde voltar). Roda na transação de quem exclui; antes do SQL da tabela, nada a fazer.
 */
export async function esquecerAnexosExcluidos(tx: Prisma.TransactionClient, empresaId: string, donos: { origem: OrigemAnexo; ids: string[] }[]): Promise<void> {
  const [{ existe }] = await tx.$queryRaw<{ existe: boolean }[]>`SELECT to_regclass('anexos_excluidos') IS NOT NULL AS existe`;
  if (!existe) return;
  await tx.anexoExcluido.deleteMany({ where: { empresaId, OR: donos.map((d) => ({ origem: d.origem, donoId: { in: d.ids } })) } });
}
