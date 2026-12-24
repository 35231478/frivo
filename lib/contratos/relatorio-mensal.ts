/**
 * PORTAL, RODADA 3 (PR 3): o RELATÓRIO MENSAL DO CONTRATO para o fiscal, como DADO (regra pura: sem banco e sem PDF).
 *
 * Por contrato e por mês ("AAAA-MM"):
 *  - a conformidade do PMOC ligado ao contrato (o plano com o contrato na ficha, como no Relatório de manutenções):
 *    "PMOC em dia: 8 de 16", pela mesma regra do portal (lib/portal/conformidade), na situação do dia da emissão;
 *  - as preventivas do mês, equipamento por equipamento, e as de meses anteriores que ainda estão fora do prazo;
 *  - os chamados do contrato abertos ou concluídos no mês (sem as OS do cronograma) e o cumprimento dos prazos deles
 *    (a mesma conta do Relatório de cumprimento de prazos, lib/prazos/cumprimento).
 *
 * Contrato de vários locais (uma rede de lojas): o relatório do contrato inteiro abre com o RESUMO POR LOCAL, uma linha
 * por loja, para a matriz; e o de um local só traz as preventivas e os chamados dele, com o CNPJ do local.
 *
 * Os textos seguem o padrão visual: rótulos e números, sem frase com verbo, sem travessão, sem o vermelho de atrasada.
 */
import { dataBR } from "@/lib/pmoc";
import {
  conformidadeDoEquipamento, diaEMes, motivoParaOCliente, prazoDaCompetencia, situacaoDaPreventiva,
  type PreventivaParaConformidade, type SituacaoPreventiva,
} from "@/lib/portal/conformidade";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Quantos meses para trás o portal oferece o relatório */
export const MESES_DO_RELATORIO = 24;

/** "Novembro de 2026" */
export function tituloDoMes(mes: string): string {
  const [a, m] = mes.split("-");
  const nome = MESES[Number(m) - 1] ?? m;
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a}`;
}

/**
 * Os meses que têm relatório: do mês de início do contrato até o mês de hoje (ou o do fim do contrato, se já passou),
 * do mais novo para o mais antigo, no máximo `MESES_DO_RELATORIO`.
 */
export function mesesDoContrato(c: { inicio: string; fim: string | null }, hoje: string): string[] {
  const ate = c.fim && c.fim.slice(0, 7) < hoje.slice(0, 7) ? c.fim.slice(0, 7) : hoje.slice(0, 7);
  const de = c.inicio.slice(0, 7);
  const saida: string[] = [];
  let [a, m] = ate.split("-").map(Number);
  while (saida.length < MESES_DO_RELATORIO) {
    const mes = `${a}-${String(m).padStart(2, "0")}`;
    if (mes < de) break;
    saida.push(mes);
    m -= 1;
    if (m === 0) { m = 12; a -= 1; }
  }
  return saida;
}

/** O mês pedido é "AAAA-MM" e tem relatório neste contrato hoje? */
export const mesDoContratoValido = (mes: unknown, c: { inicio: string; fim: string | null }, hoje: string): mes is string =>
  typeof mes === "string" && mesesDoContrato(c, hoje).includes(mes);

/** O mês que já vem escolhido: o último mês fechado (o fiscal pede o mês que terminou); o corrente só quando é o único */
export const mesPadraoDoRelatorio = (meses: string[], hoje: string): string | undefined =>
  meses.find((m) => m < hoje.slice(0, 7)) ?? meses[0];

/* ───────── o que entra ───────── */

export interface PreventivaDoRelatorio extends PreventivaParaConformidade {
  equipamentoId: string;
  equipamento: string;
  localId?: string;
  local: string;
  servico: string;
  osNumero: string | null;
}

export interface ChamadoDoRelatorio {
  numero: string;
  /** "AAAA-MM-DD" */
  abertura: string;
  servico: string;
  situacao: string;
  conclusao: string | null;
  localId?: string | null;
  local?: string;
}

/** A ART do cadastro único que cobre o contrato (a do contrato; sem ela, a de um plano ligado) */
export interface ArtDoRelatorio {
  numero: string;
  rtNome: string | null;
  /** "CREA GO-0000123/D · UF GO · RNP 1012345678" (lib/rt/registro, registroCompletoRt) */
  rtRegistro: string | null;
  /** "AAAA-MM-DD" */
  termino: string | null;
}

export interface DadosRelatorioMensal {
  empresa: { nome: string; documento: string };
  cliente: { nome: string; documento: string };
  contrato: { numero: string; inicio: string; fim: string | null };
  mes: string;
  /** O dia da emissão ("AAAA-MM-DD", Brasília) */
  hoje: string;
  /** "05/12/2026 14:30" */
  geradoEm: string;
  toleranciaDias: number;
  /** Os planos ligados ao contrato (o nome de cada um); vazio = o contrato não tem PMOC ligado */
  planos: string[];
  /** As execuções dos planos ligados, de todas as competências até a do mês */
  preventivas: PreventivaDoRelatorio[];
  chamados: ChamadoDoRelatorio[];
  /** O cumprimento dos prazos dos chamados do mês: o percentual e o texto dos medidos (null: nenhum chamado) */
  prazos: { percentual: string; medidos: string } | null;
  /** null: nenhuma ART ligada; os campos do RT e da ART não aparecem */
  art?: ArtDoRelatorio | null;
  /** O relatório de um local só (o CNPJ é o do local, quando ele tem); null/ausente: o contrato inteiro */
  local?: { nome: string; documento: string } | null;
  /** Os locais do contrato, para o resumo da matriz (só com mais de um, e no relatório do contrato inteiro) */
  locais?: { id: string; nome: string }[];
}

/* ───────── o que sai ───────── */

export interface LinhaPreventiva { equipamento: string; local: string; servico: string; os: string; situacao: string }

/** Uma linha do resumo da matriz: como está cada local no mês */
export interface LinhaLocal { local: string; pmocEmDia: string; preventivasFeitas: string; chamados: string; proximaPreventiva: string }

export interface RelatorioMensal {
  titulo: string;
  mesTitulo: string;
  /** Sem número, um rótulo curto ("Sem PMOC", "Nenhuma", "Sem chamados"): nunca o traço */
  numeros: {
    /** "8 de 16" | "Sem PMOC" */
    pmocEmDia: string;
    /** "12 de 16" das preventivas do mês | "Nenhuma" */
    preventivasFeitas: string;
    /** "87%" | "Sem chamados" | "Sem prazo definido" (chamados sem prazo medido) */
    chamadosNoPrazo: string;
    /** "12/12/2026" | "A agendar" | "Sem PMOC" */
    proximaPreventiva: string;
  };
  identificacao: { rotulo: string; valor: string }[];
  semPmoc: boolean;
  /** Vazio: contrato de um local ou relatório de um local só */
  resumoPorLocal: LinhaLocal[];
  preventivasDoMes: LinhaPreventiva[];
  pendentesAnteriores: LinhaPreventiva[];
  chamados: ChamadoDoRelatorio[];
  prazosMedidos: string | null;
  legenda: { rotulo: string; valor: string }[];
  geradoEm: string;
  empresa: string;
  nomeArquivo: string;
}

/** O texto da situação de uma preventiva no papel (rótulo e data; o motivo do cliente na linha de baixo) */
export function textoDaPreventiva(p: PreventivaParaConformidade, s: SituacaoPreventiva, hoje: string): string {
  const base = (() => {
    switch (s) {
      case "FEITA": return p.feitaEm ? `Feita em ${diaEMes(p.feitaEm)}` : "Feita";
      case "FEITA_FORA": return p.feitaEm ? `Feita em ${diaEMes(p.feitaEm)}, fora do mês` : "Feita fora do mês";
      case "PREVISTA": return p.dia >= hoje ? `Prevista para ${diaEMes(p.dia)}` : "A agendar";
      case "REAGENDADA": return `Reagendada para ${diaEMes(p.dia)}`;
      case "A_AGENDAR": return "A agendar";
      case "CANCELADA": return "Cancelada";
    }
  })();
  const motivo = s === "REAGENDADA" || s === "A_AGENDAR" ? motivoParaOCliente(p.motivoCliente) : null;
  return motivo ? `${base}\n${motivo}` : base;
}

const linha = (p: PreventivaDoRelatorio, hoje: string, tolerancia: number): LinhaPreventiva => ({
  equipamento: p.equipamento, local: p.local, servico: p.servico, os: p.osNumero ?? "",
  situacao: textoDaPreventiva(p, situacaoDaPreventiva(p, hoje, tolerancia), hoje),
});

const ordem = (a: PreventivaDoRelatorio, b: PreventivaDoRelatorio) =>
  a.periodo.localeCompare(b.periodo) || a.local.localeCompare(b.local, "pt-BR") || a.equipamento.localeCompare(b.equipamento, "pt-BR", { numeric: true }) || a.servico.localeCompare(b.servico, "pt-BR");

export function nomeArquivoRelatorioMensal(contrato: string, mes: string, local?: string | null): string {
  const limpar = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const doLocal = local ? limpar(local) : "";
  return `Contrato ${limpar(contrato) || "contrato"}${doLocal ? ` - ${doLocal}` : ""} - relatorio ${mes}.pdf`;
}

/** Os planos ligados, um por linha; a rede com um plano por loja diz só quantos são */
const PLANOS_NA_LISTA = 5;
const textoDosPlanos = (planos: string[]) => (planos.length > PLANOS_NA_LISTA ? `${planos.length} planos` : planos.join("\n"));

/** Os números das preventivas: do contrato inteiro ou de um local dele */
function numerosDasPreventivas(preventivas: PreventivaDoRelatorio[], mes: string, hoje: string, tol: number) {
  const ate = preventivas.filter((p) => p.periodo <= mes);
  // A conformidade de cada equipamento com o que vence até o mês do relatório, na situação de hoje
  const porEquip = new Map<string, PreventivaDoRelatorio[]>();
  for (const p of ate) { const l = porEquip.get(p.equipamentoId); if (l) l.push(p); else porEquip.set(p.equipamentoId, [p]); }
  const emDia = [...porEquip.values()].filter((lista) => conformidadeDoEquipamento(lista, hoje, tol).estado === "EM_DIA").length;
  // A próxima preventiva: a mais cedo de hoje em diante, entre TODAS as competências dos planos (não só até o mês)
  const proximas = preventivas
    .map((p) => ({ p, s: situacaoDaPreventiva(p, hoje, tol) }))
    .filter((x) => (x.s === "PREVISTA" || x.s === "REAGENDADA") && x.p.dia >= hoje).map((x) => x.p.dia).sort();
  const doMes = ate.filter((p) => p.periodo === mes).sort(ordem);
  const contam = doMes.filter((p) => situacaoDaPreventiva(p, hoje, tol) !== "CANCELADA").length;
  return {
    ate, doMes,
    pmocEmDia: porEquip.size ? `${emDia} de ${porEquip.size}` : "Sem preventiva",
    preventivasFeitas: contam ? `${doMes.filter((p) => p.feita).length} de ${contam}` : "Nenhuma",
    proximaPreventiva: proximas[0] ? dataBR(proximas[0]) : "A agendar",
  };
}

/** O resumo da matriz: uma linha por local do contrato, também o que não teve nada no mês */
function resumoDosLocais(d: DadosRelatorioMensal): LinhaLocal[] {
  if (d.local || (d.locais?.length ?? 0) < 2) return [];
  const linha = (nome: string, preventivas: PreventivaDoRelatorio[], chamados: ChamadoDoRelatorio[]): LinhaLocal => {
    const n = numerosDasPreventivas(preventivas, d.mes, d.hoje, d.toleranciaDias), feitos = chamados.filter((c) => c.conclusao).length;
    return {
      local: nome,
      pmocEmDia: preventivas.length ? n.pmocEmDia : "Sem PMOC", preventivasFeitas: n.preventivasFeitas,
      chamados: chamados.length ? `${feitos} de ${chamados.length} concluídos` : "Nenhum",
      proximaPreventiva: preventivas.length ? n.proximaPreventiva : "Sem PMOC",
    };
  };
  const locais = [...d.locais!].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  // o que ficou fora dos locais do contrato (o equipamento mudou de lugar, o chamado sem local): sem essa linha a soma não fecha
  const fora = (id: string | null | undefined) => !locais.some((l) => l.id === id);
  const outras = d.preventivas.filter((p) => p.periodo <= d.mes && fora(p.localId)), outros = d.chamados.filter((c) => fora(c.localId));
  return [
    ...locais.map((l) => linha(l.nome, d.preventivas.filter((p) => p.localId === l.id), d.chamados.filter((c) => c.localId === l.id))),
    ...(outras.length || outros.length ? [linha("Outros locais", outras, outros)] : []),
  ];
}

export function montarRelatorioMensal(d: DadosRelatorioMensal): RelatorioMensal {
  const tol = d.toleranciaDias;
  const { ate, doMes, ...numeros } = numerosDasPreventivas(d.preventivas, d.mes, d.hoje, tol);

  // De meses anteriores: as que seguem fora do prazo e ainda pesam (nenhuma preventiva feita depois no equipamento)
  const ultimaFeita = new Map<string, string>();
  for (const p of ate) if (p.feita && p.periodo > (ultimaFeita.get(p.equipamentoId) ?? "")) ultimaFeita.set(p.equipamentoId, p.periodo);
  const pendentes = ate.filter((p) => {
    if (p.periodo >= d.mes) return false;
    const s = situacaoDaPreventiva(p, d.hoje, tol);
    return (s === "REAGENDADA" || s === "A_AGENDAR") && p.periodo >= (ultimaFeita.get(p.equipamentoId) ?? "");
  }).sort(ordem);

  const semPmoc = d.planos.length === 0;
  const mesTitulo = tituloDoMes(d.mes);
  const tolTexto = tol ? `fim do mês de competência e mais ${tol} ${tol === 1 ? "dia" : "dias"}` : "fim do mês de competência";
  return {
    titulo: "Relatório mensal do contrato",
    mesTitulo,
    numeros: {
      pmocEmDia: semPmoc ? "Sem PMOC" : numeros.pmocEmDia,
      preventivasFeitas: numeros.preventivasFeitas,
      // o percentual do cumprimento é "—" quando nada foi medido: aqui vira rótulo ("medição" lembrava a fatura)
      chamadosNoPrazo: d.prazos && /\d/.test(d.prazos.percentual) ? d.prazos.percentual : d.chamados.length ? "Sem prazo definido" : "Sem chamados",
      proximaPreventiva: semPmoc ? "Sem PMOC" : numeros.proximaPreventiva,
    },
    identificacao: [
      { rotulo: "Cliente", valor: [d.cliente.nome, d.cliente.documento].filter(Boolean).join("\n") },
      ...(d.local ? [{ rotulo: "Local", valor: [d.local.nome, d.local.documento].filter(Boolean).join("\n") }] : []),
      { rotulo: "Contrato", valor: d.contrato.numero },
      { rotulo: "Vigência", valor: `${dataBR(d.contrato.inicio)} a ${d.contrato.fim ? dataBR(d.contrato.fim) : "indeterminado"}` },
      { rotulo: "Plano de manutenção (PMOC)", valor: semPmoc ? (d.local ? "Nenhum plano neste local" : "Nenhum plano ligado ao contrato") : textoDosPlanos(d.planos) },
      // o fiscal pede o responsável técnico: só com ART ligada (sem ART, os campos não aparecem)
      ...(d.art?.rtNome ? [{ rotulo: "Responsável técnico", valor: [d.art.rtNome, d.art.rtRegistro].filter(Boolean).join("\n") }] : []),
      ...(d.art ? [{ rotulo: "ART", valor: [d.art.numero, d.art.termino ? `Validade ${dataBR(d.art.termino)}` : null].filter(Boolean).join("\n") }] : []),
      { rotulo: "Mês de referência", valor: mesTitulo },
      { rotulo: "Situação em", valor: dataBR(d.hoje) },
    ],
    semPmoc,
    resumoPorLocal: resumoDosLocais(d),
    preventivasDoMes: doMes.map((p) => linha(p, d.hoje, tol)),
    pendentesAnteriores: pendentes.map((p) => ({ ...linha(p, d.hoje, tol), servico: `${p.servico}\n${tituloDoMes(p.periodo)}` })),
    // com vários locais, o chamado diz de qual é
    chamados: !d.local && (d.locais?.length ?? 0) > 1 ? d.chamados.map((c) => (c.local ? { ...c, servico: `${c.servico}\n${c.local}` } : c)) : d.chamados,
    prazosMedidos: d.prazos?.medidos ?? null,
    legenda: [
      { rotulo: "Em dia", valor: `Preventiva feita até o prazo: ${tolTexto} (${dataBR(prazoDaCompetencia(d.mes, tol))} para ${mesTitulo.toLowerCase()})` },
      { rotulo: "Reagendada", valor: "Fora do prazo, com nova data" },
      { rotulo: "A agendar", valor: "Fora do prazo, sem nova data" },
      { rotulo: "Aguardando", valor: "Atraso por causa do cliente" },
      { rotulo: "PMOC em dia", valor: "Equipamentos do plano sem preventiva pendente fora do prazo, na data de emissão" },
    ],
    geradoEm: d.geradoEm,
    empresa: d.empresa.nome,
    nomeArquivo: nomeArquivoRelatorioMensal(d.contrato.numero, d.mes, d.local?.nome),
  };
}
