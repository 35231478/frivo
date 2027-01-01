/**
 * Frivo IA: o RELATÓRIO PEDIDO POR ESCRITO ("dre do ano passado", "contas a pagar de novembro por fornecedor"). Regra
 * pura: acha no catálogo de Relatórios (lib/financeiro/relatorios) qual a frase descreve e monta o endereço com o
 * período e o filtro citados. Só relatório que a pessoa abre entra na conta (quem chama passa os visíveis).
 *
 * O modelo só entra quando as palavras não resolvem (lib/ia/pedido-relatorio-server), e mesmo assim só escolhe um id
 * desta lista: o período e o endereço são sempre daqui.
 */
import { z } from "zod";
import { chaveDiaBR } from "@/lib/fuso";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";
import { normalizarFala, periodoDaFala, type PeriodoFala } from "@/lib/ia/entender";

export const MAX_PEDIDO_RELATORIO = 200;
export const corpoPedidoRelatorio = z.object({ pedido: z.string().trim().min(3, "Descreva o relatório.").max(MAX_PEDIDO_RELATORIO, `Até ${MAX_PEDIDO_RELATORIO} caracteres.`) }).strict();

export interface OpcaoRelatorio {
  id: string;
  nome: string;
  href: string;
  /** "novembro de 2026", "2025"; ausente = o período padrão do relatório */
  periodo?: string;
  /** Página do sistema: pode ser salva como personalizado (a de impressão, não) */
  personalizavel: boolean;
}

/** Como o relatório recebe o período no endereço */
type Forma = "ano" | "mes" | "anoMes" | "livre" | "nenhum";
const FORMAS: Record<string, Forma> = {
  dre: "ano", "visao-de-caixa": "ano", "fluxo-mensal": "ano", "fluxo-diario": "mes", "relacao-contas": "mes",
  "faturamento-contratos": "mes", retencoes: "anoMes", inadimplentes: "nenhum", "custo-pessoal": "nenhum",
  "posicao-estoque": "nenhum", manutencoes: "nenhum",
};

/** As palavras que apontam para cada relatório (já sem acento). Peso maior = mais específico */
const PISTAS: Record<string, [RegExp, number][]> = {
  dre: [[/\bdre\b|demonstrativo de resultado|\bresultado\b/, 4], [/\blucro\b|\bprejuizo\b|receitas? e despesas?/, 3]],
  "dre-centro-custo": [[/(?:\bdre\b|\bresultado\b|\blucro\b).*centros?(?: de custo)?/, 7]],
  "fluxo-diario": [[/fluxo(?: de caixa)?/, 4], [/fluxo.*\bdiari[oa]\b|\bdia a dia\b|\bpor dia\b/, 3]],
  "fluxo-mensal": [[/fluxo(?: de caixa)?/, 3], [/fluxo.*(?:\bmensal\b|\bpor mes\b|\bmes a mes\b|\bano\b|\banual\b)/, 4]],
  "visao-de-caixa": [[/visao de caixa|regime de caixa/, 6]],
  inadimplentes: [[/inadimpl|\bdevendo\b|\bdevedor|\bquem deve\b|em atraso|\batrasad|\bcalote/, 5], [/vencid.*receber|receber.*vencid/, 3]],
  baixas: [[/\bbaixas?\b|\bpagamentos? (?:feitos?|realizados?|recebidos?)\b|recebimentos? (?:feitos?|realizados?)|\bo que (?:foi pago|entrou|recebi|paguei)\b/, 5]],
  "analise-categorias": [[/\bcategorias?\b|onde (?:gastei|gasto|gastamos)|\bgastos?\b/, 4]],
  "categorias-mensal": [[/categorias?.*(?:mes a mes|por mes|mensal|mensais)|(?:mes a mes|por mes|mensal|mensais).*categorias?/, 7]],
  "analise-centros": [[/centros? de custos?|\bcentros\b/, 5]],
  "lancamentos-centros": [[/lancamentos?.*centros?|centros?.*lancamentos?/, 8]],
  "relacao-contas": [[/relacao (?:de |das )?contas|lista (?:de |das )?contas|contas a pagar|contas a receber|\ba pagar\b|\ba receber\b/, 4]],
  "posicao-contas": [[/posicao (?:de |das )?contas|(?:contas?|a pagar|a receber).*por (?:cliente|fornecedor)/, 7]],
  retencoes: [[/retenc|\bretid|\biss retido\b|\binss retido\b/, 6]],
  "impostos-notas": [[/\bimpostos?\b|\btributos?\b|notas? fisca\w+|\bnfse?\b|\biss\b/, 5]],
  margem: [[/\bmargem\b|\blucratividade\b|\brentabilidade\b/, 6]],
  "relacao-lancamentos": [[/relacao de lancamentos|lancamentos no caixa|\bextrato\b/, 5]],
  "vendas-clientes": [[/(?:vendas?|fatur\w+|receitas?).*clientes?|(?:melhores|maiores) clientes|clientes? que mais|sem comprar|nao compram?/, 6], [/\bvendas?\b/, 3]],
  "vendas-vendedores": [[/vendedor/, 7]],
  "faturamento-contratos": [[/fatur\w+.*contratos?|contratos?.*fatur\w+/, 7], [/\bfaturamento\b/, 3]],
  "situacao-contratos": [[/\bcontratos?\b/, 4]],
  "situacao-orcamentos": [[/\borcamentos?\b|\bpropostas?\b/, 5]],
  "custo-pessoal": [[/custos? (?:de |do |com )?(?:pessoal|equipe|funcionari|colaborador)|\bfolha\b|\bsalarios?\b/, 7]],
  "compras-categorias": [[/\bcompras?\b/, 5]],
  "posicao-estoque": [[/\bestoque\b|\bsaldo de produtos?\b/, 4]],
  "giro-abc": [[/\bgiro\b|curva abc|\babc\b/, 7]],
  "movimentacoes-estoque": [[/moviment\w+.*(?:estoque|produto)|(?:entradas? e saidas?).*estoque|estoque.*(?:moviment|entradas?|saidas?)/, 7]],
  manutencoes: [[/manutenc|\bpreventivas?\b|\bpmoc\b/, 5]],
  "cumprimento-prazos": [[/\bprazos?\b|\bsla\b|\bpontualidade\b/, 6]],
};

/* ───────── Período ───────── */

interface Periodo { de: string; ate: string; mes?: string; rotulo: string }
const MES_NOME = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const pad = (n: number) => String(n).padStart(2, "0");
const fim = (a: number, m: number) => `${a}-${pad(m)}-${pad(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
const br = (k: string) => k.split("-").reverse().join("/");
const meses = (a: number, m: number, a2: number, m2: number, rotulo: string): Periodo => ({ de: `${a}-${pad(m)}-01`, ate: fim(a2, m2), rotulo });

const longe = (p: { de: string; ate: string }, hoje: string) => (p.de > hoje ? Date.parse(p.de) - Date.parse(hoje) : p.ate < hoje ? Date.parse(hoje) - Date.parse(p.ate) : 0);

/** O período da frase: o da conversa (lib/ia/entender) e mais os de relatório: trimestre, semestre, últimos N meses, ano */
export function periodoDoPedido(norm: string, agora: Date): Periodo | null {
  const [ah, mh] = chaveDiaBR(agora).split("-").map(Number);
  let x: RegExpExecArray | null;
  if ((x = /\bultimos (\d{1,2}) meses\b/.exec(norm)) && Number(x[1]) >= 1 && Number(x[1]) <= 24) {
    const ini = new Date(Date.UTC(ah, mh - Number(x[1]), 1));
    return meses(ini.getUTCFullYear(), ini.getUTCMonth() + 1, ah, mh, `últimos ${Number(x[1])} meses`);
  }
  const anoCitado = Number(/\b(20\d{2})\b/.exec(norm)?.[1]) || null;
  const ano = anoCitado ?? (/\bano passado\b/.test(norm) ? ah - 1 : ah);
  // Sem o ano, como no mês dito pelo nome: o que ainda não começou perde para o do ano anterior, se este está mais perto.
  // "DRE do quarto trimestre", em janeiro, é o que acabou de fechar, e não o de dezembro que vem
  const comAno = anoCitado !== null || /\bano passado\b|\b(?:esse|este|neste|nesse|desse|deste) ano\b/.test(norm), dia = chaveDiaBR(agora);
  const semAno = (de: (a: number) => Periodo) => (!comAno && de(ano).de > dia && longe(de(ano - 1), dia) < longe(de(ano), dia) ? de(ano - 1) : de(ano));
  const nome = { primeiro: 1, "1": 1, segundo: 2, "2": 2, terceiro: 3, "3": 3, quarto: 4, "4": 4 } as Record<string, number>;
  if ((x = /\b(primeiro|segundo|terceiro|quarto|[1-4])[oº]? trimestre\b/.exec(norm))) {
    const t = nome[x[1]]; return semAno((a) => meses(a, t * 3 - 2, a, t * 3, `${t}º trimestre de ${a}`));
  }
  if ((x = /\b(primeiro|segundo|[12])[oº]? semestre\b/.exec(norm))) {
    const t = nome[x[1]]; return semAno((a) => meses(a, t * 6 - 5, a, t * 6, `${t}º semestre de ${a}`));
  }
  if (/\btrimestre\b/.test(norm)) {
    const atual = Math.ceil(mh / 3), passado = /trimestre (?:passado|anterior)|ultimo trimestre/.test(norm);
    const [a, t] = !passado ? [ah, atual] : atual === 1 ? [ah - 1, 4] : [ah, atual - 1];
    return meses(a, t * 3 - 2, a, t * 3, `${t}º trimestre de ${a}`);
  }
  const lido = periodoDaFala(norm, agora);
  // O relatório não pergunta: com duas leituras ("contas a pagar de novembro", em dezembro), abre a mais perto de hoje
  const outra = lido?.ambiguo, hoje = chaveDiaBR(agora);
  const p: PeriodoFala | null = lido && outra && longe(outra, hoje) < longe(lido, hoje) ? { ...lido, ...outra } : lido;
  if (p?.mes) { const [a, m] = p.mes.split("-").map(Number); return { ...p, mes: p.mes, rotulo: `${MES_NOME[m - 1]} de ${a}` }; }
  if (p) {
    const inteiro = p.de.endsWith("-01-01") && p.ate.endsWith("-12-31") && p.de.slice(0, 4) === p.ate.slice(0, 4);
    return { de: p.de, ate: p.ate, rotulo: inteiro ? p.de.slice(0, 4) : p.de === p.ate ? br(p.de) : `${br(p.de)} a ${br(p.ate)}` };
  }
  return anoCitado ? meses(anoCitado, 1, anoCitado, 12, String(anoCitado)) : null;
}

/* ───────── Endereço ───────── */

function comPeriodo(id: string, q: URLSearchParams, p: Periodo | null): string | undefined {
  const forma = FORMAS[id] ?? "livre";
  if (!p || forma === "nenhum") return undefined;
  const ano = p.ate.slice(0, 4), mes = p.mes ?? p.ate.slice(0, 7);
  const nomeMes = `${MES_NOME[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;
  if (forma === "ano") { q.set("ano", ano); return ano; }
  if (forma === "mes") { q.set("mes", mes); return nomeMes; }
  if (forma === "anoMes") {
    q.set("ano", ano);
    if (p.mes) { q.set("mes", String(Number(p.mes.slice(5)))); return nomeMes; }
    return ano;
  }
  if (p.mes) q.set("mes", p.mes); else { q.set("de", p.de); q.set("ate", p.ate); }
  return p.rotulo;
}

/** O filtro do próprio relatório, quando a frase diz qual lado interessa */
function comFiltro(id: string, q: URLSearchParams, norm: string) {
  const pagar = /\ba pagar\b|\bpag(?:o|os|as|amentos?|uei|amos)\b|\bfornecedor|\bdespesas?\b|\bgast/.test(norm);
  const receber = /\ba receber\b|\breceb(?:ido|idos|idas|imentos?|i|emos)\b|\bclientes?\b|\breceitas?\b|\bentrou\b/.test(norm);
  const lado = pagar === receber ? null : pagar ? "pagar" : "receber";
  if ((id === "baixas" || id === "posicao-contas") && lado) q.set("lado", lado);
  if (id === "relacao-contas" && lado) q.set("lados", lado);
  if (id === "categorias-mensal" && lado) q.set("tipo", lado === "pagar" ? "despesas" : "receitas");
  if (id === "analise-categorias" && /\bprevist/.test(norm)) q.set("lado", "previsto");
  if (id === "vendas-clientes" && /sem comprar|nao compram?/.test(norm)) q.set("visao", "sem-comprar");
}

/** O relatório `id` com o período e o filtro da frase; null = a pessoa não abre esse relatório */
export function opcaoDoPedido(id: string, pedido: string, grupos: GrupoRelatorios[], agora: Date): OpcaoRelatorio | null {
  const r = grupos.flatMap((g) => g.relatorios).find((x) => x.id === id);
  if (!r) return null;
  const norm = normalizarFala(pedido);
  const [caminho, resto = ""] = r.href.split("?");
  const q = new URLSearchParams(resto);
  const periodo = comPeriodo(id, q, periodoDoPedido(norm, agora));
  comFiltro(id, q, norm);
  const s = q.toString();
  return { id, nome: r.nome, href: s ? `${caminho}?${s}` : caminho, ...(periodo && { periodo }), personalizavel: r.modo === "pagina" };
}

/** Os relatórios que a frase descreve, do mais provável para o menos (no máximo 3). Vazio = as palavras não resolvem */
export function relatoriosDoPedido(pedido: string, grupos: GrupoRelatorios[], agora = new Date()): OpcaoRelatorio[] {
  const norm = normalizarFala(pedido);
  const visiveis = grupos.flatMap((g) => g.relatorios.map((r) => r.id));
  const pontos = visiveis.map((id, ordem) => ({ id, ordem, p: (PISTAS[id] ?? []).reduce((s, [re, peso]) => s + (re.test(norm) ? peso : 0), 0) }))
    .filter((x) => x.p > 0).sort((a, b) => b.p - a.p || a.ordem - b.ordem);
  if (!pontos.length) return [];
  // O primeiro e quem chega perto dele: a folga grande tira o que só esbarrou numa palavra
  return pontos.filter((x) => x.p >= pontos[0].p - 1).slice(0, 3)
    .map((x) => opcaoDoPedido(x.id, pedido, grupos, agora)).filter((o): o is OpcaoRelatorio => !!o);
}

/**
 * O endereço que abre o relatório já com a barra de salvar (Relatórios › Personalizados): os mesmos parâmetros do
 * "Novo relatório personalizado". O período fica o escolhido, não o atual.
 */
export function hrefSalvarPedido(o: OpcaoRelatorio, nome: string): string {
  const [caminho, resto = ""] = o.href.split("?");
  const q = new URLSearchParams(resto);
  q.set("personalizar", "novo"); q.set("prel", o.id); q.set("pnome", nome); q.set("patual", "0");
  return `${caminho}?${q.toString()}`;
}
export const nomeDoPedido = (o: OpcaoRelatorio) => (o.periodo ? `${o.nome}, ${o.periodo}` : o.nome).slice(0, 80);
