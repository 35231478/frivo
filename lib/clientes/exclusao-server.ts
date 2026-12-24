/**
 * EXCLUIR CLIENTE (Frente F, item 5; decisão do Edione): "Excluir" só para o cadastro SEM nenhum histórico, com
 * confirmação; com histórico, só Inativar. Histórico = qualquer registro que aponte para o cliente ou para um local
 * dele, fora as partes do próprio cadastro (contatos, locais sem nada, anexos, preferências, alterações do cadastro e
 * a ligação com o fornecedor, que só se desfaz).
 *
 * As ligações vêm do schema (Prisma DMMF): uma tabela nova que aponte para o cliente conta como histórico sozinha,
 * sem precisar lembrar de pôr aqui. Sempre na empresa de quem chama.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { esquecerAnexosExcluidos } from "@/lib/anexos-excluidos-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** Partes do próprio cadastro: saem junto com o cliente (não são histórico) */
const PARTES_DO_CLIENTE = new Set(["ClienteAlteracao", "AcessoPortalEvento", "ContatoCliente", "ComunicacaoPreferencia", "AnexoCliente", "Unidade", "Fornecedor", "ClienteMarcadorVinculo"]);
const PARTES_DO_LOCAL = new Set(["ContatoClienteLocal", "UnidadeAnexo", "UnidadeAlteracao"]);
/** Os anexos, os contatos e os marcadores saem junto; as contas, compras, notas e regras aprendidas são histórico do fornecedor */
const PARTES_DO_FORNECEDOR = new Set(["FornecedorAnexo", "FornecedorContato", "FornecedorMarcadorVinculo"]);

const ROTULOS: Record<string, string> = {
  OrdemServico: "ordens de serviço", Orcamento: "orçamentos", Contrato: "contratos", ContratoUnidade: "contratos", Medicao: "faturas",
  ContaReceber: "contas a receber", ContaReceberRecorrencia: "cobranças recorrentes", NotaFiscal: "notas fiscais", Pmoc: "PMOC",
  PmocOcorrencia: "ocorrências", Equipamento: "equipamentos", PedidoCliente: "pedidos do cliente", Projeto: "projetos", Art: "ARTs",
  ArtItem: "ARTs", DocumentacaoEnvio: "envios de documentação", InteracaoCliente: "atendimentos", WhatsappConversa: "conversas de WhatsApp",
  RetornoProgramado: "retornos programados", ContaPagar: "contas a pagar", ContaPagarRecorrencia: "despesas recorrentes", PedidoCompraInterno: "pedidos de compra",
  CotacaoCompra: "cotações", PedidoCompraRecorrencia: "compras recorrentes", NotaCompra: "notas de compra", NotaRecebida: "notas recebidas",
  DeParaProdutoFornecedor: "produtos ligados às notas dele", LaudoQualidadeAr: "laudos", ConciliacaoAutomacao: "regras de conciliação",
};
export const rotuloHistorico = (modelo: string) => ROTULOS[modelo] ?? "outros registros";

interface Referencia { modelo: string; tabela: string; coluna: string }
function referenciasA(alvo: string, partes: ReadonlySet<string>): Referencia[] {
  const refs: Referencia[] = [];
  for (const m of Prisma.dmmf.datamodel.models) {
    if (partes.has(m.name)) continue;
    for (const f of m.fields) {
      if (f.kind !== "object" || f.type !== alvo || !f.relationFromFields?.length) continue;
      const escalar = m.fields.find((x) => x.name === f.relationFromFields![0]);
      refs.push({ modelo: m.name, tabela: m.dbName ?? m.name, coluna: escalar?.dbName ?? escalar!.name });
    }
  }
  return refs;
}
let cache: { cliente: Referencia[]; local: Referencia[]; fornecedor: Referencia[] } | null = null;
const referencias = () => (cache ??= {
  cliente: referenciasA("Cliente", PARTES_DO_CLIENTE), local: referenciasA("Unidade", PARTES_DO_LOCAL), fornecedor: referenciasA("Fornecedor", PARTES_DO_FORNECEDOR),
});
const q = (nome: string) => `"${nome.replace(/"/g, "")}"`;

type Leitor = Pick<typeof prisma, "$queryRawUnsafe">;

/** O histórico de cada cliente (só os que têm): id → os tipos de registro ("ordens de serviço", "faturas"…) */
export async function historicoDosClientes(empresaId: string, ids: readonly string[], db: Leitor = prisma): Promise<Map<string, string[]>> {
  const res = new Map<string, string[]>();
  if (!ids.length) return res;
  const { cliente, local } = referencias();
  const partes = [
    ...cliente.map((r) => `SELECT t.${q(r.coluna)} AS cliente_id, '${r.modelo}' AS modelo FROM ${q(r.tabela)} t WHERE t.${q(r.coluna)} = ANY($1::text[])`),
    ...local.map((r) => `SELECT u."cliente_id" AS cliente_id, '${r.modelo}' AS modelo FROM ${q(r.tabela)} t JOIN "unidades" u ON u."id" = t.${q(r.coluna)} WHERE u."cliente_id" = ANY($1::text[])`),
  ];
  // Só clientes da empresa entram na consulta
  const daEmpresa = (await db.$queryRawUnsafe<{ id: string }[]>(`SELECT "id" FROM "clientes" WHERE "empresa_id" = $1 AND "id" = ANY($2::text[])`, empresaId, [...ids])).map((r) => r.id);
  if (!daEmpresa.length) return res;
  const linhas = await db.$queryRawUnsafe<{ cliente_id: string; modelo: string }[]>(
    `SELECT DISTINCT cliente_id, modelo FROM (${partes.join(" UNION ALL ")}) h`, daEmpresa,
  );
  for (const l of linhas) {
    const rotulo = rotuloHistorico(l.modelo);
    const atual = res.get(l.cliente_id) ?? [];
    if (!atual.includes(rotulo)) atual.push(rotulo);
    res.set(l.cliente_id, atual);
  }
  return res;
}

/**
 * Os clientes que podem ser excluídos (da empresa e sem histórico). `null`: não deu para saber (a consulta falhou). A
 * ficha abre do mesmo jeito e o Excluir confere o histórico na hora do clique.
 */
export async function clientesExcluiveis(empresaId: string, ids: readonly string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set();
  // Lê todas as tabelas que apontam para o cliente (pelo schema): uma tabela nova ainda sem o SQL aplicado faz falhar
  try {
    const [historico, daEmpresa] = await Promise.all([
      historicoDosClientes(empresaId, ids),
      // async: se esta leitura quebrar já ao começar, a outra não fica com a falha solta (sem quem a trate)
      (async () => prisma.cliente.findMany({ where: { empresaId, id: { in: [...ids] } }, select: { id: true } }))(),
    ]);
    return new Set(daEmpresa.map((c) => c.id).filter((id) => !historico.has(id)));
  } catch (e) {
    console.error("[clientes] conferência de histórico para o Excluir falhou", e);
    return null;
  }
}

export type ResultadoExclusao = { ok: true; nome: string } | { ok: false; status: 404 | 409; erro: string; historico?: string[] };

/**
 * Exclui de vez o cliente sem histórico: numa transação, confere de novo, apaga os locais (e as ligações dos contatos
 * com eles), os contatos, os anexos (também os excluídos que ainda voltariam) e o cliente; o fornecedor ligado só se desliga.
 */
export async function excluirCliente(empresaId: string, id: string): Promise<ResultadoExclusao> {
  return prisma.$transaction(async (tx) => {
    const c = await tx.cliente.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, nomeFantasia: true } });
    if (!c) return { ok: false as const, status: 404 as const, erro: "Cliente não encontrado. Atualize a página." };
    const historico = (await historicoDosClientes(empresaId, [id], tx)).get(id);
    if (historico?.length) {
      return { ok: false as const, status: 409 as const, historico, erro: `Este cliente tem histórico (${historico.join(", ")}): use Inativar.` };
    }
    const locais = await tx.unidade.findMany({ where: { clienteId: id, empresaId }, select: { id: true } });
    await esquecerAnexosExcluidos(tx, empresaId, [{ origem: "CLIENTE", ids: [id] }, { origem: "UNIDADE", ids: locais.map((l) => l.id) }]);
    await tx.unidade.deleteMany({ where: { clienteId: id, empresaId } });
    await tx.contatoCliente.deleteMany({ where: { clienteId: id, empresaId } });
    await tx.anexoCliente.deleteMany({ where: { clienteId: id, empresaId } });
    await tx.fornecedor.updateMany({ where: { clienteId: id, empresaId }, data: { clienteId: null } });
    await tx.cliente.delete({ where: { id } });
    return { ok: true as const, nome: nomeExibido(c) };
  });
}

/** O histórico de quem é só fornecedor: os tipos de registro que apontam para ele ("contas a pagar", "notas de compra"…) */
export async function historicoDoFornecedor(id: string, db: Leitor = prisma): Promise<string[]> {
  const partes = referencias().fornecedor.map((r) => `SELECT '${r.modelo}' AS modelo FROM ${q(r.tabela)} t WHERE t.${q(r.coluna)} = $1`);
  const linhas = await db.$queryRawUnsafe<{ modelo: string }[]>(`SELECT DISTINCT modelo FROM (${partes.join(" UNION ALL ")}) h`, id);
  return [...new Set(linhas.map((l) => rotuloHistorico(l.modelo)))];
}

/**
 * Exclui de vez quem existe só como fornecedor (sem cliente ligado) e não tem nenhum histórico; os anexos saem junto.
 * Ligado a um cliente, quem se exclui é o cadastro do cliente: aqui é "não encontrado".
 */
export async function excluirFornecedorAvulso(empresaId: string, id: string): Promise<ResultadoExclusao> {
  return prisma.$transaction(async (tx) => {
    const f = await tx.fornecedor.findFirst({ where: { id, empresaId, clienteId: null }, select: { id: true, nome: true } });
    if (!f) return { ok: false as const, status: 404 as const, erro: "Cadastro não encontrado. Atualize a página." };
    const historico = await historicoDoFornecedor(id, tx);
    if (historico.length) {
      return { ok: false as const, status: 409 as const, historico, erro: `Este fornecedor tem histórico (${historico.join(", ")}): use Inativar.` };
    }
    await esquecerAnexosExcluidos(tx, empresaId, [{ origem: "FORNECEDOR", ids: [id] }]);
    await tx.fornecedor.delete({ where: { id } });
    return { ok: true as const, nome: f.nome };
  });
}
