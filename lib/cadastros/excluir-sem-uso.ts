import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CADASTROS, type DefCadastro, type EntidadeCadastro } from "@/lib/cadastros/registro";
import { REGIME_LABEL, type Regime } from "@/lib/folha/calculo";
import { centroSemChave } from "@/lib/cadastros/uso-sem-chave";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { grupoDoCadastro, oCadastro } from "@/lib/auditoria/cadastro";

/**
 * D-09 (aprovada pelo Edione, como no Conta Azul): fornecedor, centro de custo e modelo de encargos se EXCLUEM quando
 * nada usa e se INATIVAM quando há uso. "Uso" aqui é qualquer registro que aponta para o cadastro, aberto ou já fechado:
 * várias relações são "SetNull" no banco, e apagar com uma conta paga antiga apagaria calado o fornecedor dela. A lista
 * de relações vem do próprio schema (uma relação nova entra sozinha); o rótulo, daqui.
 */
export const EXCLUIR_SEM_USO: ReadonlySet<EntidadeCadastro> = new Set<EntidadeCadastro>(["fornecedores", "centros-custo", "modelos-encargos"]);

const ROTULOS: Record<string, [string, string]> = {
  ContaPagar: ["conta a pagar", "contas a pagar"],
  ContaReceber: ["conta a receber", "contas a receber"],
  ContaPagarRateioCentro: ["rateio de conta a pagar", "rateios de contas a pagar"],
  ContaReceberRateioCentro: ["rateio de conta a receber", "rateios de contas a receber"],
  ContaPagarRecorrencia: ["recorrência de conta a pagar", "recorrências de contas a pagar"],
  ContaReceberRecorrencia: ["recorrência de conta a receber", "recorrências de contas a receber"],
  ConciliacaoAutomacao: ["regra de conciliação", "regras de conciliação"],
  Contrato: ["contrato", "contratos"],
  Fornecedor: ["fornecedor (centro padrão)", "fornecedores (centro padrão)"],
  NotaCompra: ["nota de compra", "notas de compra"],
  NotaRecebida: ["nota recebida", "notas recebidas"],
  PedidoCompraInterno: ["pedido de compra", "pedidos de compra"],
  PedidoCompraRecorrencia: ["pedido de compra recorrente", "pedidos de compra recorrentes"],
  CotacaoCompra: ["cotação de compra", "cotações de compra"],
  DeParaProdutoFornecedor: ["produto vinculado ao fornecedor", "produtos vinculados ao fornecedor"],
  ColaboradorFolha: ["colaborador", "colaboradores"],
  Produto: ["produto", "produtos"],
  Servico: ["serviço", "serviços"],
};

export type UsoExcluir = { rotulo: string; total: number };
const pl = (n: number, [um, varios]: [string, string]) => `${n} ${n === 1 ? um : varios}`;
const juntar = (p: string[]) => (p.length <= 1 ? p.join("") : `${p.slice(0, -1).join(", ")} e ${p[p.length - 1]}`);
const delegate = (nomeModelo: string) => (prisma as unknown as Record<string, { count(a: unknown): Promise<number> }>)[nomeModelo[0].toLowerCase() + nomeModelo.slice(1)];
const nomeDoModelo = (def: DefCadastro) => def.modelo[0].toUpperCase() + def.modelo.slice(1);

/** Relações (modelo, campo) que apontam para o modelo do cadastro, pelo schema */
export function relacoesPara(nomeModelo: string): { modelo: string; campo: string }[] {
  const r: { modelo: string; campo: string }[] = [];
  for (const m of Prisma.dmmf.datamodel.models)
    for (const f of m.fields)
      if (f.type === nomeModelo && f.relationFromFields?.length === 1) r.push({ modelo: m.name, campo: f.relationFromFields[0] });
  return r;
}

/** Todo registro que aponta para ele (aberto ou fechado), somado por tipo de registro */
export async function usosParaExcluir(def: DefCadastro, id: string, empresaId: string): Promise<UsoExcluir[]> {
  const contas = await Promise.all(relacoesPara(nomeDoModelo(def)).map(async (r) => ({ modelo: r.modelo, total: await delegate(r.modelo).count({ where: { [r.campo]: id } }) })));
  const porModelo = new Map<string, number>();
  for (const c of contas) if (c.total) porModelo.set(c.modelo, (porModelo.get(c.modelo) ?? 0) + c.total);
  const usos = [...porModelo].map(([modelo, total]) => ({ total, rotulo: pl(total, ROTULOS[modelo] ?? ["registro", "registros"]) }));
  if (def.entidade !== "centros-custo") return usos;
  // O rateio da repetição e o centro dos reembolsos guardam o id sem chave no banco
  const { repeticoes, reembolso } = await centroSemChave(empresaId, id);
  return [
    ...usos,
    ...(repeticoes ? [{ total: repeticoes, rotulo: pl(repeticoes, ["rateio que se repete", "rateios que se repetem"]) }] : []),
    ...(reembolso ? [{ total: 1, rotulo: "a configuração de reembolsos" }] : []),
  ];
}

export type PreviaExcluir = { podeExcluir: boolean; usos: UsoExcluir[]; motivo: string | null };

/** O que impede excluir, com o texto para a tela e para o 409 (null = não existe nesta empresa) */
export async function previaExcluir(entidade: EntidadeCadastro, id: string, empresaId: string): Promise<PreviaExcluir | null> {
  const def = CADASTROS[entidade];
  const tabela = (prisma as unknown as Record<string, { findFirst(a: unknown): Promise<Record<string, unknown> | null> }>)[def.modelo];
  const r = await tabela.findFirst({ where: { id, empresaId } });
  if (!r) return null;
  const o = def.feminino ? "a" : "o";
  // Modelo de encargos padrão: quem não escolheu modelo usa o padrão do tipo de contrato (mesma regra do Inativar)
  if (entidade === "modelos-encargos" && r.padrao) {
    const tipo = REGIME_LABEL[r.regime as Regime] ?? String(r.regime);
    return { podeExcluir: false, usos: [], motivo: `Modelo padrão de ${tipo}: defina outro padrão antes de excluir.` };
  }
  const usos = await usosParaExcluir(def, id, empresaId);
  if (!usos.length) return { podeExcluir: true, usos, motivo: null };
  return { podeExcluir: false, usos, motivo: `Em uso: ${juntar(usos.map((u) => u.rotulo))}. Para tirar ${o} ${def.singular} das novas escolhas, inative.` };
}

/** Exclui de vez, só sem uso. Uma referência criada entre a conferência e o delete trava no banco (409, não 500). */
export async function excluirSemUso(entidade: EntidadeCadastro, id: string, empresaId: string, usuarioId?: string | null): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const p = await previaExcluir(entidade, id, empresaId);
  if (!p) return { ok: false, status: 404, erro: "Registro não encontrado. Atualize a página." };
  if (!p.podeExcluir) return { ok: false, status: 409, erro: p.motivo ?? "Em uso." };
  const def = CADASTROS[entidade];
  const tabela = (prisma as unknown as Record<string, { findFirst(a: unknown): Promise<{ nome?: string } | null>; deleteMany(a: unknown): Promise<unknown> }>)[def.modelo];
  const era = await tabela.findFirst({ where: { id, empresaId } });
  try {
    await tabela.deleteMany({ where: { id, empresaId } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003")
      return { ok: false, status: 409, erro: `Em uso. Para tirar ${def.feminino ? "a" : "o"} ${def.singular} das novas escolhas, inative.` };
    throw e;
  }
  await registrarTrilha({ empresaId, usuarioId, grupo: grupoDoCadastro(entidade), acao: `Excluiu ${oCadastro(def)}`, nome: era?.nome });
  return { ok: true };
}
