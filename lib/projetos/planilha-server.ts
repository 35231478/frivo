/**
 * PROJETOS / OBRAS (O-2) — as planilhas da obra no banco: carregar, salvar a grade inteira (com a versão que a tela
 * carregou, para não sobrescrever o trabalho de outra pessoa, e a trilha do que mudou de valor), importar do Excel
 * (o leitor da casa: lib/folha/planilha), exportar para Excel e copiar de outra obra. As regras puras estão em
 * lib/projetos/planilha.ts. Tudo filtrado pela empresa; a etapa ligada a um item é conferida (desta obra).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { gerarXlsx, lerPlanilha, type Tabela } from "@/lib/folha/planilha";
import { protegerFormula } from "@/lib/exportacao/formula";
import {
  acharCabecalho, capitulosDaImportacao, diferencasDeValor, interpretarLinhas, LABEL_GRUPO, LABEL_PLANILHA, ligacaoPorNomes, ligadasPorNome, MSG_PLANILHA_MUDOU,
  subtotalCapitulo, sugerirLigacao, totalItem, totalPlanilha, type CapituloGrade, type Ligacao, type Planilha, type PlanilhaGrade,
} from "@/lib/projetos/planilha";
import { diasDeTrabalho, grupoDe, quantidadeMaoDeObra } from "@/lib/projetos/custo";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { itensTravadosPorAditivo } from "@/lib/projetos/aditivo-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const num = (d: Prisma.Decimal | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const travar = (tx: Tx, projetoId: string, planilha: Planilha) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-planilha:${projetoId}:${planilha}`}))`;

const SELECT_ITEM = {
  id: true, ordem: true, codigo: true, descricao: true, unidade: true, quantidade: true, valorUnitario: true, etapaId: true, origem: true,
  produtoId: true, cargoId: true, pessoas: true, dias: true, custoDiaOrigem: true, atualizadoEm: true,
} as const;

/** A versão da planilha: muda a cada gravação (a tela devolve a que carregou; diferente = alguém gravou no meio) */
async function versao(db: Db, projetoId: string, planilha: Planilha): Promise<string> {
  const [c, i] = await Promise.all([
    db.projetoCapitulo.aggregate({ where: { projetoId, planilha }, _max: { atualizadoEm: true }, _count: true }),
    db.projetoItem.aggregate({ where: { projetoId, planilha }, _max: { atualizadoEm: true }, _count: true }),
  ]);
  const t = Math.max(c._max.atualizadoEm?.getTime() ?? 0, i._max.atualizadoEm?.getTime() ?? 0);
  return `${t}:${c._count}:${i._count}`;
}

async function projetoDaEmpresa(db: Db, empresaId: string, id: string, exigirAtivo: boolean) {
  const p = await db.projeto.findFirst({
    where: { id, empresaId },
    select: { id: true, ativo: true, valorFechado: true, numero: true, titulo: true, dataInicio: true, dataFim: true, incluiSabado: true, incluiDomingo: true },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (exigirAtivo && !p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  return p;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
/** O prazo da obra em dias de trabalho (a mão de obra sem dias acompanha ele) */
export const diasDoPrazo = (p: { dataInicio: Date | null; dataFim: Date | null; incluiSabado: boolean; incluiDomingo: boolean }) =>
  diasDeTrabalho(dia(p.dataInicio), dia(p.dataFim), { incluiSabado: p.incluiSabado, incluiDomingo: p.incluiDomingo });
/** Custo: a linha de mão de obra (com pessoas) tem a quantidade pessoas × dias (sem dias, o prazo da obra) */
const comMaoDeObra = <I extends { quantidade: number; pessoas: number | null; dias: number | null }>(i: I, diasPrazo: number | null): I =>
  (i.pessoas === null ? i : { ...i, quantidade: quantidadeMaoDeObra(i, diasPrazo) ?? i.quantidade });

/** A planilha para a tela: capítulos em ordem com os itens, subtotais, total e a versão */
export async function carregarPlanilha(empresaId: string, projetoId: string, planilha: Planilha) {
  const p = await projetoDaEmpresa(prisma, empresaId, projetoId, false);
  const caps = await prisma.projetoCapitulo.findMany({
    where: { projetoId, empresaId, planilha }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }],
    select: { id: true, ordem: true, codigo: true, nome: true, grupo: true, itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: SELECT_ITEM } },
  });
  const diasPrazo = planilha === "CUSTO" ? diasDoPrazo(p) : null;
  const capitulos = caps.map((c) => {
    const itens = c.itens.map((i) => comMaoDeObra({
      id: i.id, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, quantidade: num(i.quantidade) ?? 0, valorUnitario: num(i.valorUnitario) ?? 0,
      etapaId: i.etapaId, origem: i.origem, produtoId: i.produtoId, cargoId: i.cargoId, pessoas: num(i.pessoas), dias: num(i.dias), custoDiaOrigem: i.custoDiaOrigem as "MEDIA" | "DIGITADO" | null,
    }, diasPrazo));
    return { id: c.id, codigo: c.codigo, nome: c.nome, grupo: c.grupo, itens, subtotal: subtotalCapitulo({ itens }) };
  });
  // O-4 (PR C): na planilha do contrato, o acumulado medido de cada item (as medições que contam); null = nenhuma medição
  let medido: Record<string, number> | null = null;
  if (planilha === "CONTRATO") {
    const ids = capitulos.flatMap((c) => c.itens.map((i) => i.id));
    const g = ids.length ? await prisma.projetoMedicaoItem.groupBy({ by: ["itemId"], where: { empresaId, itemId: { in: ids }, medicao: { situacao: { not: "CANCELADA" } } }, _sum: { quantidadePeriodo: true } }) : [];
    if (g.length) medido = Object.fromEntries(g.map((x) => [x.itemId!, Math.round(Number(x._sum.quantidadePeriodo ?? 0) * 10000) / 10000]));
  }
  // O-6: os itens que um aditivo aprovado trouxe ("Aditivo N") ou cuja quantidade ele mudou — a grade não muda a quantidade
  // nem o preço deles, nem os exclui
  let aditivos: { origem: Record<string, string>; alterados: Record<string, string> } | null = null;
  if (planilha === "CONTRATO") {
    const t = await itensTravadosPorAditivo(prisma, empresaId, projetoId);
    if (t.origem.size || t.alterados.size) aditivos = { origem: Object.fromEntries(t.origem), alterados: Object.fromEntries(t.alterados) };
  }
  return { planilha, capitulos, total: totalPlanilha(capitulos), valorFechado: num(p.valorFechado), diasPrazo, versao: await versao(prisma, projetoId, planilha), medido, aditivos };
}
export type PlanilhaTela = Awaited<ReturnType<typeof carregarPlanilha>>;

/**
 * Grava a planilha inteira como a grade mandou: atualiza o que tem id, cria o novo, apaga o que saiu; a ordem é a da
 * lista. Recusa (409) se a planilha mudou depois que a tela carregou. A trilha da obra registra o que mudou de valor.
 */
export async function salvarPlanilha(
  empresaId: string, projetoId: string, planilha: Planilha, grade: PlanilhaGrade, quem: QuemFez,
  /** `trilha`: a linha da trilha no lugar da lista de itens (a cópia de outra obra diz de onde veio; o total entra junto) */
  opcoes: { trilha?: string } = {},
): Promise<{ versao: string; total: number; mudou: boolean }> {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId, planilha);
    const obra = await projetoDaEmpresa(tx, empresaId, projetoId, true);
    const diasPrazo = planilha === "CUSTO" ? diasDoPrazo(obra) : null;
    if (grade.base !== null && grade.base !== (await versao(tx, projetoId, planilha))) throw new ErroProjeto(null, MSG_PLANILHA_MUDOU, 409);
    const etapas = new Set((await tx.projetoEtapa.findMany({ where: { projetoId, empresaId }, select: { id: true } })).map((e) => e.id));
    // Custo: o produto e a função precisam ser da empresa
    const idsDe = (k: "produtoId" | "cargoId") => [...new Set(grade.capitulos.flatMap((c) => c.itens.map((i) => i[k]).filter((x): x is string => !!x)))];
    const produtos = new Set(planilha === "CUSTO" && idsDe("produtoId").length ? (await tx.produto.findMany({ where: { empresaId, id: { in: idsDe("produtoId") } }, select: { id: true } })).map((x) => x.id) : []);
    const cargos = new Map<string, string>(planilha === "CUSTO" && idsDe("cargoId").length ? (await tx.cargo.findMany({ where: { empresaId, id: { in: idsDe("cargoId") } }, select: { id: true, nome: true } })).map((x) => [x.id, x.nome]) : []);
    const antes = await tx.projetoCapitulo.findMany({ where: { projetoId, empresaId, planilha }, select: { id: true, nome: true, codigo: true, grupo: true, itens: { select: SELECT_ITEM } } });
    // O-6: o item que um aditivo aprovado definiu não muda de quantidade nem de preço pela grade, e não sai
    const t = planilha === "CONTRATO" ? await itensTravadosPorAditivo(tx, empresaId, projetoId) : null;
    const travas = new Map<string, string>([...(t?.alterados ?? []), ...(t?.origem ?? [])]);
    const capsAntes = new Map(antes.map((c) => [c.id, c]));
    const itensAntes = new Map(antes.flatMap((c) => c.itens.map((i) => [i.id, { ...i, capituloId: c.id }] as const)));
    const ficamCaps = new Set<string>(), ficamItens = new Set<string>();
    const depoisTrilha: { id: string; descricao: string; quantidade: number; valorUnitario: number; novo?: boolean }[] = [];
    let mudouEstrutura = false;
    for (const [ci, c] of grade.capitulos.entries()) {
      const dadosCap = { ordem: ci + 1, codigo: c.codigo, nome: c.nome, grupo: planilha === "CUSTO" ? grupoDe(c.grupo) : null };
      let capId: string;
      const capAntes = c.id ? capsAntes.get(c.id) : undefined;
      if (capAntes) {
        capId = capAntes.id;
        await tx.projetoCapitulo.update({ where: { id: capId }, data: dadosCap });
        if (capAntes.nome !== c.nome || capAntes.codigo !== c.codigo) mudouEstrutura = true;
      } else {
        capId = (await tx.projetoCapitulo.create({ data: { empresaId, projetoId, planilha, ...dadosCap }, select: { id: true } })).id;
        mudouEstrutura = true;
      }
      ficamCaps.add(capId);
      for (const [ii, bruto] of c.itens.entries()) {
        // pessoas × dias é da mão de obra (planilha de custo); na do contrato vale a quantidade digitada
        const i0 = planilha === "CUSTO" ? comMaoDeObra(bruto, diasPrazo) : bruto;
        // A linha de mão de obra leva o nome da função (o da tela não vale)
        const i = planilha === "CUSTO" && i0.cargoId && cargos.has(i0.cargoId) ? { ...i0, descricao: cargos.get(i0.cargoId)!, ...(i0.pessoas !== null && { unidade: "dia" }) } : i0;
        if (i.etapaId && !etapas.has(i.etapaId)) throw new ErroProjeto(`capitulos.${ci}.itens.${ii}.etapaId`, "Etapa não encontrada. Atualize a página.", 404);
        if (planilha === "CUSTO" && i.produtoId && !produtos.has(i.produtoId)) throw new ErroProjeto(`capitulos.${ci}.itens.${ii}.descricao`, "Produto não encontrado. Atualize a página.", 404);
        if (planilha === "CUSTO" && i.cargoId && !cargos.has(i.cargoId)) throw new ErroProjeto(`capitulos.${ci}.itens.${ii}.cargoId`, "Função não encontrada. Atualize a página.", 404);
        if (planilha === "CUSTO" && i.pessoas !== null && i.dias === null && diasPrazo === null) throw new ErroProjeto(`capitulos.${ci}.itens.${ii}.dias`, "Informe os dias: a obra não tem início e fim previstos.", 400);
        const dados = {
          capituloId: capId, ordem: ii + 1, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, valorUnitario: i.valorUnitario,
          // O-3: na planilha de custo, o material também tem etapa (a mão de obra não)
          etapaId: planilha === "CONTRATO" || i.pessoas === null ? i.etapaId : null,
          produtoId: planilha === "CUSTO" ? i.produtoId : null, cargoId: planilha === "CUSTO" ? i.cargoId : null,
          pessoas: planilha === "CUSTO" ? i.pessoas : null, dias: planilha === "CUSTO" ? i.dias : null, custoDiaOrigem: planilha === "CUSTO" ? i.custoDiaOrigem : null,
        };
        const a = i.id ? itensAntes.get(i.id) : undefined;
        const trava = a ? travas.get(a.id) : undefined;
        if (a && trava) {
          const campo = Math.abs(Number(a.quantidade) - i.quantidade) > 0.00005 ? "quantidade" : Math.abs(Number(a.valorUnitario) - i.valorUnitario) > 0.00005 ? "valorUnitario" : null;
          if (campo) throw new ErroProjeto(`capitulos.${ci}.itens.${ii}.${campo}`, `Definido pelo ${trava}. Altere por um novo aditivo.`, 409);
        }
        if (a) {
          await tx.projetoItem.update({ where: { id: a.id }, data: dados });
          ficamItens.add(a.id);
          depoisTrilha.push({ id: a.id, descricao: i.descricao, quantidade: i.quantidade, valorUnitario: i.valorUnitario });
          if (a.capituloId !== capId || a.descricao !== i.descricao || a.codigo !== i.codigo || a.unidade !== i.unidade || a.etapaId !== dados.etapaId || a.ordem !== ii + 1) mudouEstrutura = true;
        } else {
          const novo = await tx.projetoItem.create({ data: { empresaId, projetoId, planilha, origem: "CONTRATO", ...dados }, select: { id: true } });
          depoisTrilha.push({ id: novo.id, descricao: i.descricao, quantidade: i.quantidade, valorUnitario: i.valorUnitario, novo: true });
        }
      }
    }
    const sairItens = [...itensAntes.keys()].filter((id) => !ficamItens.has(id));
    const saiTravado = sairItens.find((id) => travas.has(id));
    if (saiTravado) throw new ErroProjeto(null, `O item "${itensAntes.get(saiTravado)!.descricao}" foi definido pelo ${travas.get(saiTravado)} e não sai da planilha. Cancele o aditivo para tirá-lo.`, 409);
    // O medido (e faturado) continua no contrato: sem o item, o contratado cairia e a medição ficaria sem origem
    const medidoQueSai = sairItens.length
      ? await tx.projetoMedicaoItem.findFirst({ where: { itemId: { in: sairItens }, quantidadePeriodo: { gt: 0 }, medicao: { situacao: { not: "CANCELADA" } } }, select: { itemId: true } })
      : null;
    if (medidoQueSai) throw new ErroProjeto(null, `O item "${itensAntes.get(medidoQueSai.itemId!)!.descricao}" já tem medição e não sai da planilha. Cancele a medição antes.`, 409);
    const sairCaps = [...capsAntes.keys()].filter((id) => !ficamCaps.has(id));
    if (sairItens.length) await tx.projetoItem.deleteMany({ where: { id: { in: sairItens } } });
    if (sairCaps.length) { await tx.projetoCapitulo.deleteMany({ where: { id: { in: sairCaps } } }); mudouEstrutura = true; }
    const valores = diferencasDeValor([...itensAntes.values()].map((i) => ({ id: i.id, descricao: i.descricao, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) })), depoisTrilha);
    const acao = planilha === "CONTRATO" ? "PLANILHA_CONTRATO" : "PLANILHA_CUSTO";
    if (opcoes.trilha) await registrar(tx, empresaId, projetoId, quem, acao, [opcoes.trilha, ...valores.filter((v) => v.startsWith("Total: "))].join("; "));
    else if (valores.length) await registrar(tx, empresaId, projetoId, quem, acao, valores.join("; "));
    else if (mudouEstrutura) await registrar(tx, empresaId, projetoId, quem, acao, "Organização alterada (capítulos, ordem, descrições ou etapas), sem mudança de valor");
    const total = totalPlanilha(grade.capitulos.map((c) => ({ itens: planilha === "CUSTO" ? c.itens.map((i) => comMaoDeObra(i, diasPrazo)) : c.itens })));
    return { versao: await versao(tx, projetoId, planilha), total, mudou: valores.length > 0 || mudouEstrutura };
  }, { timeout: 120_000, maxWait: 20_000 });
}

/* ───────── importar ───────── */

const comoTexto = (l: Tabela[number] | undefined): string[] => (l ?? []).map((c) => (c === null || c === undefined ? "" : String(c)));

/**
 * Lê o arquivo (xlsx ou csv) e interpreta: o cabeçalho (achado nas 15 primeiras linhas), a ligação sugerida ou a que a
 * pessoa escolheu (por nome de coluna), as linhas (capítulos e itens) e os erros por linha. Não grava nada: a tela põe
 * o resultado na grade e a pessoa salva.
 */
export function importarArquivo(buf: Buffer, nome: string, ligadas?: Record<string, string | null> | null) {
  const linhas = lerPlanilha(buf, nome);
  const ic = acharCabecalho(linhas.slice(0, 15).map(comoTexto));
  const cabecalho = comoTexto(linhas[ic]).map((h, i) => h.trim() || `Coluna ${i + 1}`);
  const ligacao: Ligacao = ligadas ? ligacaoPorNomes(cabecalho, ligadas) : sugerirLigacao(cabecalho);
  const faltando = ligacao.descricao === undefined ? ["Descrição"] : [];
  const r = faltando.length ? { linhas: [], erros: [], ignoradas: 0, total: 0 } : interpretarLinhas(linhas.slice(ic + 1), ligacao, ic + 2);
  return {
    colunas: { cabecalho, ligadas: ligadasPorNome(cabecalho, ligacao), faltando },
    capitulos: capitulosDaImportacao(r.linhas), erros: r.erros, ignoradas: r.ignoradas, total: r.total,
    itens: r.linhas.filter((l) => l.tipo === "ITEM").length,
  };
}

/* ───────── exportar ───────── */

export async function exportarPlanilha(empresaId: string, projetoId: string, planilha: Planilha): Promise<{ arquivo: Buffer; nome: string }> {
  const p = await projetoDaEmpresa(prisma, empresaId, projetoId, false);
  const t = await carregarPlanilha(empresaId, projetoId, planilha);
  // Número como número: em texto, o Excel não soma a coluna
  const n = (v: number) => Math.round(v * 10000) / 10000;
  const txt = (v: string | null) => String(protegerFormula(v ?? ""));
  const custo = planilha === "CUSTO";
  // Custo: a coluna do grupo do resultado no fim (a importação de volta ignora o que não liga)
  const g = (c: { grupo: string | null }) => (custo ? [LABEL_GRUPO[grupoDe(c.grupo)]] : []);
  const vazio = custo ? [""] : [];
  const linhas: (string | number)[][] = [["Capítulo", "Código", "Descrição", "Unidade", "Quantidade", custo ? "Custo unitário" : "Preço unitário", "Total", ...(custo ? ["Grupo"] : [])]];
  for (const c of t.capitulos) {
    linhas.push([txt(c.nome), txt(c.codigo), txt(c.nome), "", "", "", "", ...g(c)]);
    for (const i of c.itens) linhas.push([txt(c.nome), txt(i.codigo), txt(i.descricao), txt(i.unidade), n(i.quantidade), n(i.valorUnitario), n(totalItem(i)), ...g(c)]);
    linhas.push(["", "", `Subtotal ${txt(c.nome)}`, "", "", "", n(c.subtotal), ...vazio]);
  }
  linhas.push(["", "", "Total", "", "", "", n(t.total), ...vazio]);
  const arquivo = gerarXlsx([{ nome: planilha === "CONTRATO" ? "Contrato" : "Custo", linhas, larguras: [24, 10, 60, 8, 12, 16, 16, ...(custo ? [18] : [])], formatos: [undefined, undefined, undefined, undefined, undefined, "valor", "valor"] }]);
  return { arquivo, nome: `${p.numero}-${planilha === "CONTRATO" ? "planilha-contrato" : "planilha-custo"}.xlsx` };
}

/* ───────── copiar de outra obra ───────── */

/** As outras obras da empresa que têm esta planilha (para o "Copiar de outra obra") */
export async function obrasComPlanilha(empresaId: string, projetoId: string, planilha: Planilha) {
  const l = await prisma.projeto.findMany({
    where: { empresaId, id: { not: projetoId }, itens: { some: { planilha } } }, orderBy: { criadoEm: "desc" }, take: 100,
    select: { id: true, numero: true, titulo: true, _count: { select: { itens: { where: { planilha } } } } },
  });
  return l.map((p) => ({ id: p.id, numero: p.numero, titulo: p.titulo, itens: p._count.itens }));
}

/**
 * Copia a planilha de outra obra da empresa para esta, SUBSTITUINDO a atual (a tela pergunta antes). A etapa ligada vai
 * para a etapa de mesmo nome desta obra (sem ela, o item fica sem etapa). A trilha registra a cópia.
 */
export async function copiarPlanilha(empresaId: string, projetoId: string, origemId: string, planilha: Planilha, quem: QuemFez): Promise<{ itens: number }> {
  const origem = await projetoDaEmpresa(prisma, empresaId, origemId, false);
  const t = await carregarPlanilha(empresaId, origemId, planilha);
  const etapasOrigem = new Map((await prisma.projetoEtapa.findMany({ where: { projetoId: origemId }, select: { id: true, nome: true } })).map((e) => [e.id, e.nome]));
  const etapasDestino = new Map((await prisma.projetoEtapa.findMany({ where: { projetoId, empresaId }, select: { id: true, nome: true } })).map((e) => [e.nome.trim().toLowerCase(), e.id]));
  const capitulos: CapituloGrade[] = t.capitulos.map((c) => ({
    id: null, codigo: c.codigo, nome: c.nome, grupo: c.grupo as CapituloGrade["grupo"],
    itens: c.itens.map((i) => ({ ...i, id: null, etapaId: i.etapaId ? etapasDestino.get((etapasOrigem.get(i.etapaId) ?? "").trim().toLowerCase()) ?? null : null })),
  }));
  const atual = await versao(prisma, projetoId, planilha);
  const n = capitulos.reduce((s, c) => s + c.itens.length, 0);
  // Substitui: tudo o que existe sai (a grade manda só os capítulos copiados, sem ids); uma linha só na trilha
  await salvarPlanilha(empresaId, projetoId, planilha, { base: atual, capitulos }, quem, { trilha: `${LABEL_PLANILHA[planilha]} copiada de ${origem.numero} ${origem.titulo} (${n} ${n === 1 ? "item" : "itens"})` });
  return { itens: n };
}
