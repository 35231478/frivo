/**
 * CONTAGEM DO ALMOXARIFADO com "Controlar estoque do veículo" ligado (decisão do dono, 22/12): o que se espera achar no
 * almoxarifado é o saldo da empresa menos o que está nos veículos. Antes a contagem comparava com o saldo da empresa
 * inteira, e o material dos veículos virava falta.
 *
 *   esperado = saldo da empresa na hora da contagem − soma do que está em cada veículo naquela hora
 *
 * O que está em cada veículo:
 *  - com contagem aprovada: o saldo de lib/estoque/veiculo (base + carregado − usado). Se a primeira contagem do veículo
 *    foi feita DEPOIS da do almoxarifado, a conta volta dela (base − carregado + usado no intervalo);
 *  - sem contagem aprovada: só o que se sabe, carregado − usado (a tela avisa quais são);
 *  - nunca menos que zero: usar mais do que havia no veículo quer dizer que saiu do almoxarifado sem registro, e a saída
 *    já baixou o saldo da empresa;
 *  - o separado para a OS e carregado para ela não conta: a separação já o tirou do saldo da empresa.
 *
 * Tudo por empresaId, lido de uma vez para todos os produtos. Quem grava e quem aprova: lib/estoque/contagem-server.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { manuaisComLocal, movimentosDosLocais } from "@/lib/estoque/locais-movimentos";

type Db = Prisma.TransactionClient | typeof prisma;

export interface NoVeiculo { veiculoId: string; quantidade: number; semContagem: boolean }
/** A conta que a tela mostra: empresa − veículos − outros locais = esperado */
export interface ContaAlmoxarifado { empresa: number; veiculos: number; locais: number; esperado: number; porVeiculo: NoVeiculo[] }

interface Mov { quantidade: number; em: number; aprovadoEm?: number }
export interface MovimentoDoVeiculo { base: Mov[]; carregado: Mov[]; usado: Mov[] }

const soma = (l: readonly Mov[]) => l.reduce((s, m) => s + m.quantidade, 0);

/** Conta pura: quanto de um produto está num veículo na hora `t` (sem nenhuma contagem: só o carregado e o usado) */
export function noVeiculoEm({ base, carregado, usado }: MovimentoDoVeiculo, t: number): { quantidade: number; semContagem: boolean } {
  const entre = (l: readonly Mov[], de: number, ate: number) => soma(l.filter((m) => m.em > de && m.em <= ate));
  const antes = base.filter((b) => b.em <= t).sort((a, b) => b.em - a.em)[0];
  const depois = antes ? undefined : [...base].sort((a, b) => a.em - b.em)[0];
  const q = antes ? antes.quantidade + entre(carregado, antes.em, t) - entre(usado, antes.em, t)
    : depois ? depois.quantidade - entre(carregado, t, depois.em) + entre(usado, t, depois.em)
      : entre(carregado, -Infinity, t) - entre(usado, -Infinity, t);
  return { quantidade: Math.max(0, arred(q)), semContagem: !antes && !depois };
}

/** `ate`: no item já aprovado, a hora da aprovação (o que outras contagens corrigiram depois não muda a conta dele) */
export interface ItemContado { id: string; produtoId: string; contadoEm: Date; ate?: Date | null }

/**
 * O que entrou e saiu de cada veículo (produto → veículo → movimentos): as contagens aprovadas, o carregado, o usado em
 * campo e a entrada ou saída manual feita no veículo (Nova movimentação). `aprovados` vem junto para quem confere contagem.
 */
export async function movimentosDosVeiculos(db: Db, empresaId: string, produtoIds: readonly string[] | null, exceto?: string) {
  const produtoId = produtoIds ? { in: [...new Set(produtoIds)] } : undefined;
  const [aprovados, carregados, usados, manuais] = await Promise.all([
    db.contagemEstoqueItem.findMany({
      where: { empresaId, ...(produtoId && { produtoId }), situacao: "APROVADO", quantidade: { not: null }, contadoEm: { not: null }, ...(exceto && { contagemId: { not: exceto } }) },
      select: { produtoId: true, quantidade: true, contadoEm: true, aprovadoEm: true, movimentacaoId: true, contagem: { select: { localTipo: true, veiculoId: true } } },
    }),
    db.estoqueTransferencia.findMany({ where: { empresaId, ...(produtoId && { produtoId }) }, orderBy: { criadoEm: "asc" }, select: { produtoId: true, veiculoId: true, ordemServicoId: true, quantidade: true, criadoEm: true } }),
    db.atividadeMaterial.findMany({ where: { empresaId, produtoId: produtoId ?? { not: null }, veiculoId: { not: null }, removidoEm: null, osMaterialId: null }, select: { produtoId: true, veiculoId: true, quantidade: true, criadoEm: true } }),
    manuaisComLocal(db, empresaId, produtoIds),
  ]);
  const osIds = [...new Set(carregados.map((c) => c.ordemServicoId).filter((x): x is string => !!x))];
  const separados = osIds.length ? await db.osMaterial.findMany({ where: { ordemServicoId: { in: osIds }, ordemServico: { empresaId }, produtoId: produtoId ?? { not: null }, quantidadeSeparada: { gt: 0 } }, select: { ordemServicoId: true, produtoId: true, quantidadeSeparada: true } }) : [];
  const separado = new Map<string, number>();
  for (const s of separados) { const k = `${s.ordemServicoId}|${s.produtoId}`; separado.set(k, (separado.get(k) ?? 0) + Number(s.quantidadeSeparada)); }

  const porProduto = new Map<string, Map<string, MovimentoDoVeiculo>>();
  const dele = (produto: string, veiculo: string) => {
    let vs = porProduto.get(produto);
    if (!vs) porProduto.set(produto, (vs = new Map()));
    let v = vs.get(veiculo);
    if (!v) vs.set(veiculo, (v = { base: [], carregado: [], usado: [] }));
    return v;
  };
  for (const a of aprovados) if (a.contagem.localTipo === "VEICULO" && a.contagem.veiculoId)
    dele(a.produtoId, a.contagem.veiculoId).base.push({ quantidade: Number(a.quantidade), em: a.contadoEm!.getTime(), aprovadoEm: a.aprovadoEm?.getTime() });
  for (const c of carregados) {
    const k = `${c.ordemServicoId}|${c.produtoId}`;
    const q = Number(c.quantidade);
    const jaSaiu = q > 0 ? Math.min(q, separado.get(k) ?? 0) : 0;
    if (jaSaiu) separado.set(k, arred((separado.get(k) ?? 0) - jaSaiu));
    if (arred(q - jaSaiu) !== 0) dele(c.produtoId, c.veiculoId).carregado.push({ quantidade: arred(q - jaSaiu), em: c.criadoEm.getTime() });
  }
  for (const u of usados) dele(u.produtoId!, u.veiculoId!).usado.push({ quantidade: Number(u.quantidade), em: u.criadoEm.getTime() });
  for (const m of manuais.veiculos) dele(m.produtoId, m.localId).carregado.push({ quantidade: m.quantidade, em: m.data.getTime() });
  return { aprovados, porProduto };
}

/** No veículo que ainda não tem contagem do produto: o que foi registrado nele até ali (entrou − usado). Já contado: fora do mapa */
export async function registradoNoVeiculo(db: Db, empresaId: string, veiculoId: string, produtoIds: readonly string[], quando: Date): Promise<Map<string, number>> {
  const { porProduto } = await movimentosDosVeiculos(db, empresaId, produtoIds);
  const saida = new Map<string, number>();
  for (const [produtoId, veiculos] of porProduto) {
    const mov = veiculos.get(veiculoId), v = mov && noVeiculoEm(mov, quando.getTime());
    if (v?.semContagem) saida.set(produtoId, v.quantidade);
  }
  return saida;
}

/**
 * A conta de cada item contado (id → conta), na hora em que ele foi contado. `contagemId` = a própria contagem (o ajuste
 * dela não entra). O que outras contagens corrigiram depois entra no saldo da empresa: as do almoxarifado (a falta não é
 * lançada duas vezes) e as de veículo contadas antes (o saldo do veículo já vem corrigido; o da empresa tem de vir junto).
 * O ajuste de outro local fica de fora dos dois lados: ele não muda o que está aqui.
 *
 * O que está nos outros locais de estoque também sai da conta (lib/estoque/locais-server). `comVeiculos: false` (o
 * estoque do veículo desligado) desconta só esses outros locais.
 */
export async function contasDoAlmoxarifado(db: Db, empresaId: string, contagemId: string, itens: readonly ItemContado[], { comVeiculos = true }: { comVeiculos?: boolean } = {}): Promise<Map<string, ContaAlmoxarifado>> {
  const contas = new Map<string, ContaAlmoxarifado>();
  if (!itens.length) return contas;
  const produtoIds = [...new Set(itens.map((i) => i.produtoId))];
  const [{ aprovados, porProduto }, nosOutrosLocais] = await Promise.all([movimentosDosVeiculos(db, empresaId, produtoIds, contagemId), movimentosDosLocais(db, empresaId, produtoIds)]);
  const ajustes = await db.movimentacaoEstoque.findMany({ where: { empresaId, id: { in: aprovados.map((a) => a.movimentacaoId).filter((x): x is string => !!x) } }, select: { id: true, quantidade: true, data: true } });
  const ajustePorId = new Map(ajustes.map((a) => [a.id, a]));

  for (const i of itens) {
    const t = i.contadoEm.getTime();
    const ultimo = await db.movimentacaoEstoque.findFirst({
      where: { empresaId, produtoId: i.produtoId, data: { lte: i.contadoEm } },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], select: { saldoApos: true },
    });
    const ate = i.ate?.getTime() ?? Infinity;
    const depois = aprovados.filter((a) => a.produtoId === i.produtoId && (a.aprovadoEm?.getTime() ?? 0) <= ate && a.contagem.localTipo !== "LOCAL" && (a.contagem.localTipo !== "VEICULO" || a.contadoEm!.getTime() <= t))
      .reduce((s, a) => { const m = a.movimentacaoId ? ajustePorId.get(a.movimentacaoId) : undefined; return m && m.data.getTime() > t ? s + Number(m.quantidade) : s; }, 0);
    const empresa = arred(Number(ultimo?.saldoApos ?? 0) + depois);
    const porVeiculo = (comVeiculos ? [...(porProduto.get(i.produtoId) ?? [])] : [])
      .map(([veiculoId, v]) => ({ veiculoId, ...noVeiculoEm({ ...v, base: v.base.filter((b) => (b.aprovadoEm ?? 0) <= ate) }, t) }))
      .filter((v) => v.quantidade > 0);
    const veiculos = arred(porVeiculo.reduce((s, v) => s + v.quantidade, 0));
    const locais = arred(nosOutrosLocais.filter((m) => m.produtoId === i.produtoId && m.data.getTime() <= t).reduce((s, m) => s + m.quantidade, 0));
    contas.set(i.id, { empresa, veiculos, locais, esperado: arred(empresa - veiculos - locais), porVeiculo });
  }
  return contas;
}
