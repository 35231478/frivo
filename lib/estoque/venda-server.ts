/**
 * QA-38: a venda de produto sem OS baixa o estoque ao faturar, e cancelar a fatura devolve (como a venda de produto no
 * Conta Azul). O produto que está numa OS sai pelo consumo da OS, nunca por aqui.
 *
 * Uma regra só, sem estado novo: `acertar…` compara quanto a venda deve ter tirado do estoque AGORA com o que o razão já
 * registra para ela e lança a diferença. Chamar de novo não muda nada. A venda é reconhecida no razão pelo ref_id:
 *  - "venda:orc:<id>": o orçamento faturado (uma ou várias faturas parciais são a mesma venda);
 *  - "venda:fat:<id>": o produto lançado direto numa fatura sem OS, sem orçamento e sem contrato.
 *
 * No orçamento, o que está nas OS dele não conta: na OS viva, o material dela; na cancelada, só o que foi consumido.
 * Por isso gerar a OS depois de faturar devolve ao estoque (a OS separa e consome), e cancelar essa OS volta a baixar.
 */
import type { Prisma } from "@prisma/client";
import { movimentar } from "@/lib/estoque/servidor";
import { arred, PREFIXO_VENDA } from "@/lib/estoque/regras";
import { abrirKits } from "@/lib/produtos/kit-server";
import { temModulo } from "@/lib/modulos/servidor";
import { rotuloMedicao } from "@/lib/faturamento/fatura";

type Tx = Prisma.TransactionClient;
interface Quem { empresaId: string; usuarioId?: string | null }

/** A fatura que ainda não foi liberada (ou foi cancelada) não vendeu nada */
const NAO_FATURADA = ["RASCUNHO", "AGUARDANDO_APROVACAO", "CANCELADA"] as const;
const somar = (m: Map<string, number>, id: string, q: number) => m.set(id, arred((m.get(id) ?? 0) + q));

/** Leva o razão da venda ao alvo por produto. O kit de produtos entra pelos itens dele, que são o que sai (ordem fixa: duas vendas dos mesmos produtos trancam na mesma ordem) */
async function levarAoAlvo(tx: Tx, quem: Quem, refId: string, vendido: Map<string, number>, rotulo: string): Promise<string[]> {
  const alvo = await abrirKits(quem.empresaId, vendido, tx);
  const lancado = await tx.movimentacaoEstoque.groupBy({ by: ["produtoId"], where: { empresaId: quem.empresaId, refId }, _sum: { quantidade: true } });
  const fora = new Map(lancado.map((l) => [l.produtoId, arred(-Number(l._sum.quantidade ?? 0))]));
  const ids = [...new Set([...alvo.keys(), ...fora.keys()])];
  if (!ids.length) return [];
  const produtos = await tx.produto.findMany({
    where: { empresaId: quem.empresaId, id: { in: ids } }, orderBy: { id: "asc" },
    select: { id: true, nome: true, controlaEstoque: true },
  });
  const avisos: string[] = [];
  for (const p of produtos) {
    const saiu = fora.get(p.id) ?? 0;
    // Sem controle de estoque, nada novo sai; o que já tinha saído ainda pode voltar
    const falta = arred((p.controlaEstoque ? alvo.get(p.id) ?? 0 : Math.min(saiu, alvo.get(p.id) ?? 0)) - saiu);
    if (falta === 0) continue;
    const r = await movimentar({
      empresaId: quem.empresaId, produtoId: p.id, operacao: falta > 0 ? "SAIDA" : "ESTORNO_SAIDA", valor: Math.abs(falta), usuarioId: quem.usuarioId, refId,
      observacao: `${falta > 0 ? "Venda" : "Venda desfeita"} — ${rotulo} · ${p.nome}`,
    }, tx);
    if (falta > 0 && r.aviso) avisos.push(`${p.nome}: ${r.aviso}`);
  }
  return avisos;
}

/** O que as OS do orçamento já levam (ou levaram) de cada produto */
async function nasOsDoOrcamento(tx: Tx, empresaId: string, orcamentoId: string) {
  const ordens = await tx.ordemServico.findMany({
    where: { empresaId, OR: [{ orcamentoOrigemId: orcamentoId }, { orcamentos: { some: { orcamentoId } } }] },
    select: {
      status: true,
      materiais: { where: { produtoId: { not: null } }, select: { produtoId: true, quantidade: true, quantidadeConsumida: true } },
      materiaisCampo: { where: { produtoId: { not: null }, removidoEm: null, osMaterialId: null, baixado: { gt: 0 } }, select: { produtoId: true, baixado: true } },
    },
  });
  const levado = new Map<string, number>();
  for (const os of ordens) {
    for (const m of os.materiais) somar(levado, m.produtoId!, os.status === "CANCELADA" ? Number(m.quantidadeConsumida) : Math.max(Number(m.quantidade), Number(m.quantidadeConsumida)));
    for (const c of os.materiaisCampo) somar(levado, c.produtoId!, Number(c.baixado));
  }
  return levado;
}

/** Acerta o estoque da venda de um orçamento. Devolve os avisos de saldo negativo. */
export async function acertarVendaDoOrcamento(tx: Tx, quem: Quem, orcamentoId: string): Promise<string[]> {
  if (!(await temModulo(quem.empresaId, "estoque"))) return [];
  const refId = `${PREFIXO_VENDA}orc:${orcamentoId}`;
  // Faturar, cancelar e gerar OS ao mesmo tempo: um de cada vez neste orçamento
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${refId}))`;
  const orc = await tx.orcamento.findFirst({ where: { id: orcamentoId, empresaId: quem.empresaId }, select: { codigo: true, produtos: { select: { produtoId: true, quantidade: true } } } });
  if (!orc) return [];
  const vendidos = new Set((await tx.medicaoItem.findMany({
    where: { orcamentoId, tipo: "PRODUTO", produtoId: { not: null }, ordemServicoId: null, medicao: { empresaId: quem.empresaId, status: { notIn: [...NAO_FATURADA] } } },
    select: { produtoId: true }, distinct: ["produtoId"],
  })).map((i) => i.produtoId!));
  const linhas = new Map<string, number>();
  for (const p of orc.produtos) if (p.produtoId && vendidos.has(p.produtoId)) somar(linhas, p.produtoId, Number(p.quantidade));
  // Kits abertos antes de descontar as OS: nelas o material já é cada item do kit
  const alvo = await abrirKits(quem.empresaId, linhas, tx);
  if (alvo.size) for (const [id, q] of await nasOsDoOrcamento(tx, quem.empresaId, orcamentoId)) if (alvo.has(id)) alvo.set(id, Math.max(0, arred(alvo.get(id)! - q)));
  return levarAoAlvo(tx, quem, refId, alvo, `Orçamento ${orc.codigo}`);
}

/** Acerta o estoque do que a fatura vende: os orçamentos dela e os produtos lançados direto, sem OS nem contrato. */
export async function acertarVendaDaFatura(tx: Tx, quem: Quem, medicaoId: string): Promise<string[]> {
  if (!(await temModulo(quem.empresaId, "estoque"))) return [];
  const m = await tx.medicao.findFirst({
    where: { id: medicaoId, empresaId: quem.empresaId },
    select: { numero: true, avulsa: true, status: true, contratoId: true, itens: { select: { tipo: true, produtoId: true, quantidade: true, orcamentoId: true, ordemServicoId: true, osItemId: true } } },
  });
  if (!m) return [];
  const avisos: string[] = [];
  const orcamentos = [...new Set(m.itens.filter((i) => i.tipo === "PRODUTO" && !i.ordemServicoId).map((i) => i.orcamentoId).filter((x): x is string => !!x))].sort();
  for (const id of orcamentos) avisos.push(...await acertarVendaDoOrcamento(tx, quem, id));

  const refId = `${PREFIXO_VENDA}fat:${medicaoId}`;
  const alvo = new Map<string, number>();
  if (!(NAO_FATURADA as readonly string[]).includes(m.status) && !m.contratoId) {
    for (const i of m.itens) if (i.tipo === "PRODUTO" && i.produtoId && !i.orcamentoId && !i.ordemServicoId && !i.osItemId) somar(alvo, i.produtoId, Number(i.quantidade));
  }
  avisos.push(...await levarAoAlvo(tx, quem, refId, alvo, rotuloMedicao(m)));
  return avisos;
}

/** A OS mudou de vida (cancelada ou reaberta): acerta a venda dos orçamentos dela. */
export async function acertarVendaDaOs(tx: Tx, quem: Quem, osId: string): Promise<void> {
  const os = await tx.ordemServico.findFirst({ where: { id: osId, empresaId: quem.empresaId }, select: { orcamentoOrigemId: true, orcamentos: { select: { orcamentoId: true } } } });
  const ids = [...new Set([os?.orcamentoOrigemId, ...(os?.orcamentos.map((o) => o.orcamentoId) ?? [])].filter((x): x is string => !!x))].sort();
  for (const id of ids) await acertarVendaDoOrcamento(tx, quem, id);
}
