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
import { primeiroSaldoDoVeiculo, saldosDoVeiculo } from "@/lib/estoque/veiculo";
import { manuaisComLocal, movimentosDosLocais } from "@/lib/estoque/locais-movimentos";

type Db = Prisma.TransactionClient | typeof prisma;

export interface NoVeiculo { veiculoId: string; quantidade: number; semContagem: boolean }
/** A conta que a tela mostra: empresa − veículos − outros locais = esperado */
export interface ContaAlmoxarifado { empresa: number; veiculos: number; locais: number; esperado: number; porVeiculo: NoVeiculo[] }

interface Mov { quantidade: number; em: number; aprovadoEm?: number }
export interface MovimentoDoVeiculo { base: Mov[]; carregado: Mov[]; usado: Mov[] }

const soma = (l: readonly Mov[]) => l.reduce((s, m) => s + m.quantidade, 0);

/** Conta pura: quanto de um produto está num veículo na hora `t` (sem nenhuma contagem: só o carregado e o usado) */
export function noVeiculoEm({ base, carregado, usado }: MovimentoDoVeiculo, t: number): { quantidade: number; semContagem: boolean; sumiuDepois?: number } {
  const entre = (l: readonly Mov[], de: number, ate: number) => soma(l.filter((m) => m.em > de && m.em <= ate));
  const antes = base.filter((b) => b.em <= t).sort((a, b) => b.em - a.em)[0];
  const depois = antes ? undefined : [...base].sort((a, b) => a.em - b.em)[0];
  const q = antes ? antes.quantidade + entre(carregado, antes.em, t) - entre(usado, antes.em, t)
    : depois ? depois.quantidade - entre(carregado, t, depois.em) + entre(usado, t, depois.em)
      : entre(carregado, -Infinity, t) - entre(usado, -Infinity, t);
  // Voltando da primeira contagem: abaixo de zero quer dizer que a falta aconteceu depois de `t`
  return { quantidade: Math.max(0, arred(q)), semContagem: !antes && !depois, ...(depois && q < 0 && { sumiuDepois: arred(-q) }) };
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
      select: { id: true, contagemId: true, saldoSistema: true, produtoId: true, quantidade: true, contadoEm: true, aprovadoEm: true, movimentacaoId: true, contagem: { select: { localTipo: true, veiculoId: true } } },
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

/** Conta pura: o carregado menos o usado até `t`, com o sinal (usar mais do que entrou dá negativo) */
export const registradoAte = ({ carregado, usado }: MovimentoDoVeiculo, t: number) => arred(soma(carregado.filter((m) => m.em <= t)) - soma(usado.filter((m) => m.em <= t)));

export interface ItemDoVeiculo { id: string; produtoId: string; contado: number; contadoEm: Date }

/**
 * O saldo do sistema de cada item contado NUM VEÍCULO (id → saldo), com o estoque do veículo ligado. Já contado antes: o
 * saldo do veículo naquela hora (lib/estoque/veiculo). Na PRIMEIRA contagem do produto no veículo:
 *  - almoxarifado ainda sem contagem aprovada do produto: o saldo da empresa pode já trazer o que está no veículo. O
 *    contado vira a base, sem diferença, e o registrado que não foi achado é falta;
 *  - almoxarifado já contado: aquela contagem deixou no saldo da empresa só o que estava no almoxarifado e o registrado
 *    no veículo. O que se acha a mais entra, senão o que está no veículo sairia do almoxarifado e o deixaria negativo.
 */
export async function saldosNoVeiculoContado(db: Db, empresaId: string, veiculoId: string, itens: readonly ItemDoVeiculo[]): Promise<Map<string, number>> {
  const saldos = new Map<string, number>();
  if (!itens.length) return saldos;
  const { aprovados, porProduto } = await movimentosDosVeiculos(db, empresaId, itens.map((i) => i.produtoId));
  const doVeiculo = (produtoId: string) => porProduto.get(produtoId)?.get(veiculoId) ?? { base: [], carregado: [], usado: [] };
  const comBase = itens.filter((i) => doVeiculo(i.produtoId).base.some((b) => b.em <= i.contadoEm.getTime()));
  for (const t of new Set(comBase.map((i) => i.contadoEm.getTime()))) {
    const daHora = comBase.filter((i) => i.contadoEm.getTime() === t);
    const achados = await saldosDoVeiculo(empresaId, veiculoId, daHora.map((i) => i.produtoId), db, new Date(t));
    for (const i of daHora) saldos.set(i.id, achados.get(i.produtoId) ?? 0);
  }
  for (const i of itens) {
    if (saldos.has(i.id)) continue;
    const mov = doVeiculo(i.produtoId), t = i.contadoEm.getTime();
    if (mov.base.length) { saldos.set(i.id, arred(i.contado)); continue; }                // contado depois, em outra contagem: aquela é a base
    const deposito = aprovados.filter((a) => a.produtoId === i.produtoId && a.contagem.localTipo === "ALMOXARIFADO").sort((a, b) => b.contadoEm!.getTime() - a.contadoEm!.getTime())[0];
    if (!deposito) { saldos.set(i.id, primeiroSaldoDoVeiculo(i.contado, Math.max(0, registradoAte(mov, t)))); continue; }
    const tD = deposito.contadoEm!.getTime();
    let descontado = Math.max(0, registradoAte(mov, tD));
    if (descontado) {
      // Contado com o estoque do veículo desligado: aquela contagem não descontou veículo nenhum
      const conta = (await contasDoAlmoxarifado(db, empresaId, deposito.contagemId, [{ id: deposito.id, produtoId: i.produtoId, contadoEm: deposito.contadoEm!, ate: deposito.aprovadoEm }])).get(deposito.id)!;
      if (conta.veiculos && Number(deposito.saldoSistema) === arred(conta.empresa - conta.locais)) descontado = 0;
    }
    saldos.set(i.id, arred(descontado + registradoAte(mov, t) - registradoAte(mov, tD)));
  }
  return saldos;
}

/**
 * A conta de cada item contado (id → conta), na hora em que ele foi contado. `contagemId` = a própria contagem (o ajuste
 * dela não entra). O que outras contagens corrigiram depois entra no saldo da empresa: as do almoxarifado (a falta não é
 * lançada duas vezes) e as de veículo contadas antes (o saldo do veículo já vem corrigido; o da empresa tem de vir junto).
 * A PRIMEIRA contagem de um veículo entra mesmo se foi feita depois: a conta do veículo volta dela.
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
    const vistos = new Map([...(porProduto.get(i.produtoId) ?? [])].map(([veiculoId, v]) => {
      const base = v.base.filter((b) => (b.aprovadoEm ?? 0) <= ate);
      return [veiculoId, { ...noVeiculoEm({ ...v, base }, t), primeira: Math.min(...base.map((b) => b.em)) }] as const;
    }));
    const depois = aprovados.filter((a) => a.produtoId === i.produtoId && (a.aprovadoEm?.getTime() ?? 0) <= ate && a.contagem.localTipo !== "LOCAL").reduce((s, a) => {
      const m = a.movimentacaoId ? ajustePorId.get(a.movimentacaoId) : undefined;
      if (!m || m.data.getTime() <= t) return s;
      const quando = a.contadoEm!.getTime(), carro = a.contagem.localTipo === "VEICULO" ? vistos.get(a.contagem.veiculoId!) : undefined;
      if (a.contagem.localTipo === "VEICULO" && quando > t) return comVeiculos && carro && quando === carro.primeira ? s + Number(m.quantidade) + (carro.sumiuDepois ?? 0) : s;
      return s + Number(m.quantidade);
    }, 0);
    const empresa = arred(Number(ultimo?.saldoApos ?? 0) + depois);
    const porVeiculo = (comVeiculos ? [...vistos] : []).map(([veiculoId, v]) => ({ veiculoId, quantidade: v.quantidade, semContagem: v.semContagem })).filter((v) => v.quantidade > 0);
    const veiculos = arred(porVeiculo.reduce((s, v) => s + v.quantidade, 0));
    const locais = arred(nosOutrosLocais.filter((m) => m.produtoId === i.produtoId && m.data.getTime() <= t).reduce((s, m) => s + m.quantidade, 0));
    contas.set(i.id, { empresa, veiculos, locais, esperado: arred(empresa - veiculos - locais), porVeiculo });
  }
  return contas;
}
