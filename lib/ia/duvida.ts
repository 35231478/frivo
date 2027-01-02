/**
 * Frivo IA, assunto 2 da IA confiável: a DÚVIDA vira pergunta com opções, nunca escolha calada. Puro, sem banco.
 *  - período com duas leituras ("fluxo de janeiro", em dezembro): a regra pergunta antes do modelo, sem gastar nada,
 *    e cada opção refaz a mesma pergunta com a data inteira;
 *  - nome repetido: as opções que a ferramenta devolveu (`escolher`) viram botões abaixo da resposta.
 */
import { baixaDita } from "@/lib/ia/pedido-baixa";
import { normalizarFala, semAcento, type OutraLeitura, type PeriodoFala } from "@/lib/ia/entender";
import { gastoDito } from "@/lib/ia/pedido-despesa";

export interface OpcaoIA {
  rotulo: string;
  /** O que o botão envia como a próxima pergunta */
  pergunta: string;
  /** A escolha é entre clientes parecidos: o grupo de botões ganha o rótulo do campo */
  campo?: "cliente";
}

const MAX_OPCOES = 6;
const semIntervalo = (r: string) => r.replace(/ \(.*\)$/, "");
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A pergunta com o trecho do período trocado pela data inteira; sem achar o trecho (número falado), a data vai no fim */
function comPeriodo(pergunta: string, expressao: string, rotulo: string): string {
  const trecho = expressao.replace(/^ate /, "");
  const plano = semAcento(pergunta.toLowerCase());
  const i = plano.length === pergunta.length ? plano.search(new RegExp(`(?<![a-z0-9/])${trecho.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?![a-z0-9/])`)) : -1;
  if (i < 0) return `${pergunta.trim()} (${rotulo})`;
  const novo = /^dia /.test(trecho) ? `dia ${rotulo}` : rotulo;
  return pergunta.slice(0, i) + novo + pergunta.slice(i + trecho.length);
}

/* Pedido de ação: a data pode ser só texto ("anota que volta em janeiro"), e o cartão mostra a que vale */
const PARA_FAZER = /\b(?:lan[cs](?:a|e|ar)|poe|ponha|bot(?:a|e|ar)|coloc(?:a|ar)|coloque|cri(?:a|e|ar)|abr(?:e|a|ir)|marc(?:a|ar)|marque|remarc(?:a|ar)|remarque|agendar|agende|cobr(?:a|e|ar)|cadastr(?:a|e|ar)|registr(?:a|e|ar)|anot(?:a|e|ar)|emit(?:e|a|ir)|ger(?:a|e|ar)|mud(?:a|e|ar)|adi(?:a|e|ar)|cancel(?:a|e|ar)|estorn(?:a|e|ar)|renov(?:a|e|ar)|prepar(?:a|e|ar)|envi(?:a|e|ar)|troc(?:a|ar)|troque|divid(?:e|a|ir)|parcel(?:a|e|ar)|bai?xa|fe[iy]?(?:ch|x)(?:a|e|ar|ei)|conclu(?:a|e|i|ir)|encerr?(?:a|e|ar|ei)|finali[sz](?:a|e|ar|ei)|terminei|usei)\b/;

/** A pergunta com período de duas leituras: o que dizer e as opções, a mais antiga primeiro */
export function duvidaDoPeriodo(pergunta: string, p: PeriodoFala): { resposta: string; opcoes: OpcaoIA[] } | null {
  if (!p.ambiguo || PARA_FAZER.test(normalizarFala(pergunta)) || gastoDito(normalizarFala(pergunta))) return null;
  // "até dia 10": a leitura vale pelo fim, não pelo intervalo desde hoje
  const nome = (x: OutraLeitura) => (x.mes ? semIntervalo(x.rotulo) : /^ate /.test(p.expressao) ? x.rotulo.split(" a ").at(-1)! : x.rotulo);
  const leituras = [p as OutraLeitura, p.ambiguo].sort((a, b) => a.ate.localeCompare(b.ate)).map(nome);
  if (baixaDita(normalizarFala(pergunta))) return null;
  return {
    resposta: `Qual período: ${leituras.join(" ou ")}?`,
    opcoes: leituras.map((r) => ({ rotulo: maiuscula(r), pergunta: comPeriodo(pergunta, p.expressao, r) })),
  };
}

/** As opções dos resultados da última consulta que pediram para escolher ("cliente", "técnico", "conta") */
export function opcoesDosResultados(dados: unknown[]): OpcaoIA[] {
  const nomes: string[] = [], campos = new Set<string>();
  for (const d of dados) {
    const x = d as { escolher?: unknown; opcoes?: unknown } | null;
    if (!x || typeof x !== "object" || typeof x.escolher !== "string" || !Array.isArray(x.opcoes)) continue;
    campos.add(x.escolher);
    for (const o of x.opcoes) if (typeof o === "string" && o.trim()) nomes.push(o.trim().slice(0, 160));
  }
  const opcoes = opcoesDeNomes(nomes);
  return campos.size === 1 && campos.has("cliente") ? opcoes.map((o) => ({ ...o, campo: "cliente" as const })) : opcoes;
}

/** Um botão por nome (o toque responde à pergunta que a conversa acabou de fazer) */
export function opcoesDeNomes(nomes: string[]): OpcaoIA[] {
  const unicos = [...new Set(nomes)].slice(0, MAX_OPCOES);
  return unicos.length > 1 ? unicos.map((n) => ({ rotulo: n, pergunta: n })) : [];
}
