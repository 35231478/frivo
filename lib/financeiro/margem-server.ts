/**
 * Margem por OS, obra, contrato, cliente e técnico no servidor (as regras em lib/financeiro/margem.ts): lê só da empresa o que já existe e
 * manda os lançamentos com o dia e a quem pertencem.
 *  - A receita: as contas a receber do período pela competência (competenciaDaEmpresa, a mesma da DRE) e as retenções
 *    na fonte das faturas, somadas de volta à conta.
 *  - Os custos: as saídas do estoque para as OS, a compra direta para a OS fora do estoque, as atividades concluídas, as despesas de campo aprovadas e, na obra, as
 *    notas de compra e as contas a pagar ligadas a ela (as regras do custo real, lib/projetos/custo-real-server.ts).
 */
import { emLotesDeIds } from "@/lib/lotes-ids";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela, type PeriodoTela } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { comprasDaOsForaDoEstoque, comprasSemNotaNaObra, custosNaObra, passouPeloEstoque } from "@/lib/compras/custo-na-obra-server";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { precosDasFaturas } from "@/lib/financeiro/desconto-itens-server";
import { reajustarValores } from "@/lib/financeiro/parcelas";
import { movimentosDasOs } from "@/lib/estoque/custo-os-server";
import { custoDasHoras } from "@/lib/projetos/custo-real";
import { contaAceitaObra, horasComCusto, SELECT_ATIVIDADE_CUSTO, SELECT_COMPRA_DA_CONTA } from "@/lib/projetos/custo-real-server";
import {
  SEM_CLIENTE, SEM_TECNICO, dividirPorTecnico, mesesDoPeriodo, montarMargem, rotuloNumero, visaoDaUrl, visoesPermitidas, type EntidadeMargem, type HorasNaOs, type LancamentoMargem, type Margem, type VisaoMargem,
} from "@/lib/financeiro/margem";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Um dia antes e dois depois do período (o instante de Brasília cabe na faixa; o dia exato é conferido na chave) */
function faixaLarga(de: string, ate: string) {
  const d = new Date(`${de}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  const a = new Date(`${ate}T00:00:00Z`); a.setUTCDate(a.getUTCDate() + 2);
  return { gte: d, lt: a };
}

export interface FontesMargem {
  lancamentos: LancamentoMargem[];
  entidades: Record<VisaoMargem, Map<string, EntidadeMargem>>;
}

/** Os lançamentos de margem do período e o que eles citam. `porTecnico`: também a divisão das OS por quem trabalhou */
export async function fontesDaMargem(empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma, porTecnico = false): Promise<FontesMargem> {
  const { de, ate } = dias;
  const noPeriodo = (dia: string) => dia >= de && dia <= ate;
  const larga = faixaLarga(de, ate);

  /* ── Os custos do período: não dependem da receita, então já saem junto com ela (as mesmas consultas) ── */
  const custos = Promise.all([
    // Cada saída (e estorno) para uma OS, com o custo (a mesma regra do custo real da obra)
    movimentosDasOs(db, empresaId, { faixa: larga }),
    db.atividadeOs.findMany({
      where: { empresaId, status: { not: "CANCELADA" }, iniciadaEm: { not: null }, concluidaEm: { ...larga, not: null } },
      select: SELECT_ATIVIDADE_CUSTO,
    }),
    db.despesaCampo.findMany({
      where: { empresaId, ordemServicoId: { not: null }, status: "APROVADA", data: larga },
      select: { ordemServicoId: true, valor: true, categoria: true, data: true },
    }),
    // Os itens das notas lançadas ligados a uma obra que não deram entrada no estoque (o que entrou conta na saída)
    db.$queryRaw<{ projeto_id: string; valor: Prisma.Decimal; data: Date; nota_id: string; numero_item: number }[]>`
      SELECT i.projeto_id, i.valor_total AS valor, n.data_emissao AS data, n.id AS nota_id, i.numero_item
      FROM notas_compra_itens i JOIN notas_compra n ON n.id = i.nota_id
      WHERE n.empresa_id = ${empresaId} AND n.status = 'LANCADA' AND i.projeto_id IS NOT NULL
        AND n.data_emissao >= ${larga.gte} AND n.data_emissao < ${larga.lt}
        AND NOT ${passouPeloEstoque(empresaId, { ref: Prisma.sql`n.id`, produto: Prisma.sql`i.produto_id`, obra: Prisma.sql`i.projeto_id` })}`,
    comprasDaOsForaDoEstoque(db, empresaId, { faixa: larga }),
    db.contaPagar.findMany({
      where: {
        empresaId, projetoId: { not: null }, status: { not: "CANCELADO" },
        OR: [
          { dataCompetencia: larga },
          { AND: [{ dataCompetencia: null }, { dataVencimento: larga }] },
          { AND: [{ dataCompetencia: null }, { dataVencimento: null }, { criadoEm: larga }] },
        ],
      },
      select: { projetoId: true, valorTotal: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, notaCompraId: true, reembolsoTipo: true, tecnicoId: true, despesaCampo: { select: { id: true } }, recebimentoCompra: SELECT_COMPRA_DA_CONTA },
    }),
  ]);
  custos.catch(() => {}); // se a receita falhar antes, o erro dos custos não fica solto (o await abaixo ainda o lança)

  /* ── A receita: as contas do período e as retenções somadas de volta ── */
  const [competencia, retencoes] = await Promise.all([
    competenciaDaEmpresa(empresaId, { de, ate }, agora, db),
    retencoesDoPeriodo(empresaId, { de, ate }, agora, db),
  ]);
  const receitas = competencia.todas.filter((l) => l.lista === "receber" && !l.encargo); // juros, multa, desconto e tarifa da baixa não são receita do serviço
  const retido = new Map<string, number>();
  // Em lotes (lib/lotes-ids): 3 anos de receitas passam de 27 mil ids, perto do limite de parâmetros do PostgreSQL
  const contas = await emLotesDeIds([...new Set([...receitas.map((l) => l.contaId), ...retencoes.map((r) => r.contaId)])], (lote) => db.contaReceber.findMany({
    where: { empresaId, id: { in: lote } },
    select: { id: true, clienteId: true, medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, medicao: { select: { contratoId: true } } },
  }));
  const origem = new Map(contas.map((c) => [c.id, c]));
  // A fatura com vários contratos tem uma conta por contrato: cada uma leva a parte dela da retenção, pelo valor
  const valorDaConta = new Map<string, number>();
  for (const l of receitas) valorDaConta.set(l.contaId, (valorDaConta.get(l.contaId) ?? 0) + l.valor);
  for (const r of retencoes) {
    const daFatura = r.medicaoId ? contas.filter((c) => c.medicaoId === r.medicaoId && valorDaConta.has(c.id)).map((c) => c.id) : [];
    const soma = daFatura.reduce((s, id) => s + valorDaConta.get(id)!, 0);
    let falta = r.total;
    (daFatura.length > 1 && soma > 0 ? daFatura : [r.contaId]).forEach((id, k, xs) => {
      const parte = k === xs.length - 1 ? falta : r2((r.total * valorDaConta.get(id)!) / soma);
      falta = r2(falta - parte);
      retido.set(id, r2((retido.get(id) ?? 0) + parte));
    });
  }
  const medicaoIds = [...new Set(contas.flatMap((c) => (c.medicaoId ? [c.medicaoId] : [])))];
  const itens = await emLotesDeIds(medicaoIds, (lote) => db.medicaoItem.findMany({
    where: { medicaoId: { in: lote }, medicao: { empresaId } },
    select: { id: true, medicaoId: true, ordemServicoId: true, orcamentoId: true, valorTotal: true, osItem: { select: { ordemServicoId: true } } },
  }));
  // O desconto do contrato não sai da parte das OS cobradas na mesma fatura
  const precos = await precosDasFaturas(db, empresaId, medicaoIds);
  // A OS do orçamento (a que ele gerou): o item da fatura e a conta do orçamento apontam para o orçamento
  const orcamentos = [...new Set([...itens.flatMap((i) => (i.orcamentoId && !i.ordemServicoId ? [i.orcamentoId] : [])), ...contas.flatMap((c) => (c.orcamentoId && !c.medicaoId ? [c.orcamentoId] : []))])];
  const osDoOrcamento = new Map((await emLotesDeIds(orcamentos, (lote) => db.ordemServico.findMany({
    where: { empresaId, orcamentoOrigemId: { in: lote } }, select: { id: true, orcamentoOrigemId: true },
  }))).map((o) => [o.orcamentoOrigemId!, o.id]));
  const itensDaFatura = new Map<string, { os: string | null; valor: number }[]>();
  for (const i of itens) {
    // O material de campo do contrato: a linha da fatura aponta para o item da OS
    const os = i.ordemServicoId ?? i.osItem?.ordemServicoId ?? (i.orcamentoId ? osDoOrcamento.get(i.orcamentoId) ?? null : null);
    itensDaFatura.set(i.medicaoId, [...(itensDaFatura.get(i.medicaoId) ?? []), { os, valor: precos.get(i.id)?.liquido ?? Number(i.valorTotal) }]);
  }

  const [saidas, atividades, despesas, notas, compras, pagar] = await custos;
  const atividadesNoPeriodo = atividades.filter((a) => noPeriodo(chaveDiaBR(a.concluidaEm!)));

  /* ── A OS de cada coisa: a obra (ProjetoOs) e o contrato dela ── */
  const osIds = new Set<string>();
  for (const v of itensDaFatura.values()) for (const i of v) if (i.os) osIds.add(i.os);
  for (const o of osDoOrcamento.values()) osIds.add(o);
  for (const s of saidas) osIds.add(s.osId);
  for (const a of atividadesNoPeriodo) osIds.add(a.ordemServicoId);
  for (const d of despesas) osIds.add(d.ordemServicoId!);
  for (const c of compras) osIds.add(c.osId);
  const [ordens, vinculos] = osIds.size ? await Promise.all([
    db.ordemServico.findMany({
      where: { empresaId, id: { in: [...osIds] } },
      select: { id: true, numero: true, contratoId: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    db.projetoOs.findMany({ where: { empresaId, ordemServicoId: { in: [...osIds] } }, select: { ordemServicoId: true, projetoId: true } }),
  ]) : [[], []];
  const ordem = new Map(ordens.map((o) => [o.id, o]));
  const obraDaOs = new Map(vinculos.map((v) => [v.ordemServicoId!, v.projetoId]));
  /** As chaves de um valor da OS (a saída do estoque que aponta para OS de outra empresa ou apagada não entra) */
  const daOs = (os: string) => (ordem.has(os) ? { os, obra: obraDaOs.get(os) ?? null, contrato: ordem.get(os)!.contratoId ?? null, cliente: ordem.get(os)!.clienteId ?? SEM_CLIENTE } : null);

  const lancamentos: LancamentoMargem[] = [];
  const empurrar = (l: LancamentoMargem) => { if (l.valor && noPeriodo(l.dia)) lancamentos.push({ ...l, valor: r2(l.valor) }); };

  // A receita: a conta da fatura vai às OS dos itens na proporção de cada um; a obra e o contrato levam a conta inteira
  // quando ela é deles (o campo na conta, ou o contrato da fatura); senão, a parte das OS deles
  // A retenção é da nota e fica no mês dela: entra uma vez, na linha do dia original. Sem essa linha no período (o saldo
  // renegociado foi para outro mês, renegociacao-competencia.ts), entra sozinha no dia da nota
  const comRetencao = new Set(receitas.filter((l) => !l.renegociada).map((l) => l.contaId));
  const retencoesSozinhas = [...retido].filter(([id]) => !comRetencao.has(id)).flatMap(([contaId, valor]) => {
    const r = retencoes.find((x) => x.contaId === contaId);
    return r ? [{ contaId, valor, dia: r.dia, renegociada: undefined, sozinha: true }] : [];
  });
  for (const l of [...receitas, ...retencoesSozinhas]) {
    const c = origem.get(l.contaId);
    if (!c) continue;
    const valor = r2(l.valor + (l.renegociada || "sozinha" in l ? 0 : retido.get(l.contaId) ?? 0));
    // No cliente, a conta inteira uma vez só (com OS, com contrato ou avulsa)
    empurrar({ tipo: "receita", valor, dia: l.dia, cliente: c.clienteId ?? SEM_CLIENTE });
    const obraInteira = c.projetoId ?? null;
    const contratoInteiro = c.contratoId ?? c.medicao?.contratoId ?? null;
    if (obraInteira || contratoInteiro) empurrar({ tipo: "receita", valor, dia: l.dia, obra: obraInteira, contrato: contratoInteiro });
    let partes: { os: string; valor: number }[] = [];
    if (c.medicaoId) {
      const lista = itensDaFatura.get(c.medicaoId) ?? [];
      const soma = lista.reduce((s, i) => s + i.valor, 0);
      // A parte de cada OS em centavos que somam a conta (100,00 em 3 itens iguais = 33,34 + 33,33 + 33,33, e não 99,99)
      const comOs = lista.filter((i) => i.os && i.valor);
      const naConta = soma > 0 ? reajustarValores(lista.map((i) => i.valor), valor) : [];
      if (soma > 0) partes = comOs.map((i) => ({ os: i.os!, valor: naConta[lista.indexOf(i)] }));
    } else if (c.orcamentoId && osDoOrcamento.has(c.orcamentoId)) {
      partes = [{ os: osDoOrcamento.get(c.orcamentoId)!, valor }];
    }
    for (const p of partes) {
      const k = daOs(p.os);
      if (!k) continue;
      empurrar({ tipo: "receita", valor: p.valor, dia: l.dia, os: k.os, obra: obraInteira || contratoInteiro ? null : k.obra, contrato: obraInteira || contratoInteiro ? null : k.contrato });
      // Só a obra (ou só o contrato) inteira: a outra visão leva a parte da OS
      if (obraInteira && !contratoInteiro && k.contrato) empurrar({ tipo: "receita", valor: p.valor, dia: l.dia, contrato: k.contrato });
      if (contratoInteiro && !obraInteira && k.obra) empurrar({ tipo: "receita", valor: p.valor, dia: l.dia, obra: k.obra });
    }
  }

  const nomeDoTecnico = new Map<string, string>();
  for (const s of saidas) {
    const k = daOs(s.osId);
    if (k) empurrar({ tipo: "material", valor: s.valor ?? 0, dia: chaveDiaBR(s.data), ...k });
  }
  for (const { atividade, horas } of await horasComCusto(db, empresaId, atividadesNoPeriodo)) {
    const k = daOs(atividade.ordemServicoId);
    const valor = horas.reduce((s, h) => s + custoDasHoras(h.horas, h.custoHora), 0);
    if (!k) continue;
    empurrar({ tipo: "maoDeObra", valor, dia: chaveDiaBR(atividade.concluidaEm!), ...k });
    if (porTecnico) for (const h of horas) {
      empurrar({ tipo: "maoDeObra", valor: custoDasHoras(h.horas, h.custoHora), dia: chaveDiaBR(atividade.concluidaEm!), tecnico: h.tecnicoId });
      nomeDoTecnico.set(h.tecnicoId, h.nome);
    }
  }
  for (const d of despesas) {
    const k = daOs(d.ordemServicoId!);
    if (k) empurrar({ tipo: d.categoria === "MATERIAL" ? "material" : "despesaCampo", valor: Number(d.valor), dia: chaveDiaCivil(d.data), ...k });
  }
  // A compra direta para a OS que não passou pelo estoque; a obra que já conta por outro caminho não conta de novo
  for (const c of compras) {
    const k = daOs(c.osId);
    if (k) empurrar({ tipo: "material", valor: c.valor, dia: c.dia, ...k, ...(c.naObra && { obra: null }) });
  }
  const custoDosItens = await custosNaObra(empresaId, notas.map((n) => ({ notaId: n.nota_id, numeroItem: n.numero_item, valor: n.valor })), db);
  for (const [k, n] of notas.entries()) empurrar({ tipo: "material", valor: custoDosItens[k], dia: chaveDiaCivil(n.data), obra: n.projeto_id });
  for (const c of await comprasSemNotaNaObra(db, empresaId, { faixa: larga })) empurrar({ tipo: "material", valor: c.valor, dia: c.dia, obra: c.projetoId });
  // A conta que já conta por outra fonte (nota, compra sem nota da obra, reembolso, colaborador) não entra de novo
  for (const c of pagar) {
    if (!contaAceitaObra(c)) continue;
    empurrar({ tipo: "terceiros", valor: Number(c.valorTotal), dia: chaveDiaCivil(c.dataCompetencia ?? c.dataVencimento ?? c.criadoEm), obra: c.projetoId });
  }

  /* ── Por técnico: a OS dividida pelas horas de quem trabalhou nela, em qualquer mês ── */
  if (porTecnico) {
    const comValor = [...new Set(lancamentos.flatMap((l) => (l.os && l.tipo !== "maoDeObra" ? [l.os] : [])))];
    const todas = await emLotesDeIds(comValor, (lote) => db.atividadeOs.findMany({
      where: { empresaId, ordemServicoId: { in: lote }, status: { not: "CANCELADA" }, iniciadaEm: { not: null }, concluidaEm: { not: null } }, select: SELECT_ATIVIDADE_CUSTO,
    }));
    const horasDaOs = new Map<string, Map<string, number>>();
    for (const { atividade, horas } of await horasComCusto(db, empresaId, todas)) {
      const m = horasDaOs.get(atividade.ordemServicoId) ?? new Map<string, number>();
      for (const h of horas) { m.set(h.tecnicoId, (m.get(h.tecnicoId) ?? 0) + h.horas); nomeDoTecnico.set(h.tecnicoId, h.nome); }
      horasDaOs.set(atividade.ordemServicoId, m);
    }
    // A ordem das pessoas é a do nome: o centavo que sobra fica sempre com a mesma
    const pesos = new Map<string, HorasNaOs[]>([...horasDaOs].map(([os, m]) => [os, [...m].map(([tecnicoId, horas]) => ({ tecnicoId, horas }))
      .sort((a, b) => (nomeDoTecnico.get(a.tecnicoId) ?? "").localeCompare(nomeDoTecnico.get(b.tecnicoId) ?? "", "pt-BR") || (a.tecnicoId < b.tecnicoId ? -1 : 1))]));
    for (const l of dividirPorTecnico(lancamentos, pesos)) lancamentos.push(l);
  }

  /* ── O que cada linha mostra ── */
  const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? nomeExibido(c) : "");
  const obraIds = [...new Set(lancamentos.flatMap((l) => (l.obra ? [l.obra] : [])))];
  const contratoIds = [...new Set(lancamentos.flatMap((l) => (l.contrato ? [l.contrato] : [])))];
  const [obras, contratos] = await Promise.all([
    obraIds.length ? db.projeto.findMany({ where: { empresaId, id: { in: obraIds } }, select: { id: true, numero: true, titulo: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : [],
    contratoIds.length ? db.contrato.findMany({ where: { empresaId, id: { in: contratoIds } }, select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : [],
  ]);
  // O custo só da obra (nota de compra, terceiros) é do cliente dela
  const clienteDaObra = new Map(obras.map((o) => [o.id, o.clienteId]));
  for (const l of lancamentos) if (l.obra && l.tipo !== "receita" && !l.os) l.cliente = clienteDaObra.get(l.obra) ?? SEM_CLIENTE;
  const clienteIds = [...new Set(lancamentos.flatMap((l) => (l.cliente && l.cliente !== SEM_CLIENTE ? [l.cliente] : [])))];
  const clientes = await emLotesDeIds(clienteIds, (lote) => db.cliente.findMany({ where: { empresaId, id: { in: lote } }, select: { id: true, nome: true, nomeFantasia: true } }));
  const semDono = (id: string, rotulo: string): [string, EntidadeMargem] => [id, { id, rotulo, detalhe: "", href: "" }];
  const entidades: FontesMargem["entidades"] = {
    os: new Map(ordens.map((o) => [o.id, { id: o.id, rotulo: rotuloNumero("OS", o.numero), detalhe: nomeCliente(o.cliente), href: `/ordens/${o.id}` }])),
    obra: new Map(obras.map((o) => [o.id, { id: o.id, rotulo: `${o.numero} · ${o.titulo}`, detalhe: nomeCliente(o.cliente), href: `/projetos/${o.id}` }])),
    contrato: new Map(contratos.map((o) => [o.id, { id: o.id, rotulo: rotuloNumero("Contrato", o.numero), detalhe: nomeCliente(o.cliente), href: `/contratos/${o.id}` }])),
    cliente: new Map([...clientes.map((c): [string, EntidadeMargem] => [c.id, { id: c.id, rotulo: nomeExibido(c), detalhe: "", href: `/clientes/${c.id}` }]), semDono(SEM_CLIENTE, "Sem cliente")]),
    tecnico: new Map([...[...nomeDoTecnico].map(([id, nome]): [string, EntidadeMargem] => [id, { id, rotulo: nome, detalhe: "", href: `/colaboradores/${id}` }]), semDono(SEM_TECNICO, "Sem técnico")]),
  };
  // O valor de uma obra ou contrato de outra empresa (o campo gravado errado) não entra
  const valido = (l: LancamentoMargem) => ({
    ...l,
    obra: l.obra && entidades.obra.has(l.obra) ? l.obra : null,
    contrato: l.contrato && entidades.contrato.has(l.contrato) ? l.contrato : null,
    cliente: l.cliente ? (entidades.cliente.has(l.cliente) ? l.cliente : SEM_CLIENTE) : null,
  });
  return { lancamentos: lancamentos.map(valido), entidades };
}

export interface MargemDaEmpresa extends Margem { periodo: PeriodoTela }

/**
 * A tela e o Exportar: a visão, o item (o mês a mês dele) e o período (sem período: o ano). `verFolha`: quem pede tem
 * Custo de pessoal; sem isso, a visão por técnico (o custo de cada pessoa) abre a por OS.
 */
export async function margemDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, verFolha = false): Promise<MargemDaEmpresa> {
  const semPeriodo = !["mes", "de", "ate", "periodo"].some((k) => um(sp[k]));
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora);
  // O intervalo aberto de um lado: do começo do ano, ou até hoje (o mesmo ano)
  const hoje = hojeBR(agora);
  const de = periodo.dias?.de ?? `${(periodo.dias?.ate ?? hoje).slice(0, 4)}-01-01`;
  const ate = periodo.dias?.ate ?? (de <= hoje ? hoje : `${de.slice(0, 4)}-12-31`);
  const pedida = visaoDaUrl(um(sp.visao));
  const visao = visoesPermitidas(verFolha).includes(pedida) ? pedida : "os";
  const f = await fontesDaMargem(empresaId, { de, ate }, agora, db, visao === "tecnico");
  const m = montarMargem({
    lancamentos: f.lancamentos, visao, entidades: f.entidades[visao], meses: mesesDoPeriodo(de, ate),
    item: um(sp.item) || null,
  });
  return { ...m, periodo: periodoTela(periodo) };
}
