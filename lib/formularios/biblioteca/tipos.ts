/**
 * Biblioteca de formulários de climatização: os tipos e como um modelo é montado (puro, sem banco).
 *  - A pergunta tem uma chave estável dentro do modelo; a condição aponta para a chave de uma pergunta anterior.
 *  - Faixa (mínimo e máximo) só com a fonte junto; sem fonte, a medição leva só a unidade e a faixa fica em branco.
 *  - A rotina de cada equipamento diz a partir de que preventiva o item entra: a trimestral repete a mensal e
 *    acrescenta os itens dela, e assim até a anual (CGU, rotinas mínimas: "executar todos os serviços de rotina mensal").
 */
import { TIPOS_PERGUNTA, type CampoPergunta, type TipoPergunta } from "../perguntas";
import type { FonteId } from "./fontes";

export type EquipamentoId = "split" | "piso-teto" | "cassete" | "vrf" | "splitao" | "chiller" | "camara-fria";
export type ServicoId =
  | "preventiva-mensal" | "preventiva-trimestral" | "preventiva-semestral" | "preventiva-anual"
  | "higienizacao" | "corretiva" | "instalacao" | "teste" | "vistoria";

/** A pergunta como é escrita na biblioteca */
export interface P {
  t: TipoPergunta; l: string;
  /** Chave, quando outra pergunta depende desta */ k?: string;
  /** Texto de ajuda */ d?: string;
  /** Obrigatória */ obr?: boolean;
  op?: unknown;
  /** Só aparece quando a resposta da chave é o valor */ se?: readonly [chave: string, valor: string];
  /** De onde vem a faixa (obrigatória quando há mínimo ou máximo) */ fonte?: FonteId;
}

export interface PerguntaBiblioteca extends CampoPergunta { chave: string; fonte?: FonteId }

export interface ModeloBiblioteca {
  /** Estável: é o que fica gravado na cópia (origem_biblioteca) */
  id: string;
  /** Sobe quando o conteúdo do modelo muda; a cópia já importada não muda */
  versao: number;
  equipamento: EquipamentoId; servico: ServicoId;
  nome: string; descricao: string;
  perguntas: PerguntaBiblioteca[];
  /** Os documentos de onde sai o conteúdo; vazio = modelo de uso geral, sem documento de referência */
  fontes: FonteId[];
}

/* ───────── Perguntas ───────── */

type Extra = Partial<Omit<P, "t" | "l">>;
/** Conferência: Sim / Não / Atenção (Sim = conforme) */
export const ok = (l: string, e: Extra = {}): P => ({ t: "SIM_NAO_ATENCAO", l, ...e });
export const simNao = (l: string, e: Extra = {}): P => ({ t: "SIM_NAO", l, ...e });
export const texto = (l: string, e: Extra = {}): P => ({ t: "TEXTO_CURTO", l, ...e });
export const longo = (l: string, e: Extra = {}): P => ({ t: "TEXTO_LONGO", l, ...e });
export const foto = (l: string, e: Extra = {}): P => ({ t: "FOTO", l, ...e });
export const fotos = (l: string, e: Extra = {}): P => ({ t: "MULTIPLAS_IMAGENS", l, ...e });
export const uma = (l: string, opcoes: readonly string[], e: Extra = {}): P => ({ t: "SELECAO_UNICA", l, op: [...opcoes], ...e });
export const varias = (l: string, opcoes: readonly string[], e: Extra = {}): P => ({ t: "MULTIPLA_ESCOLHA", l, op: [...opcoes], ...e });
/** Medição: a unidade sempre; a faixa fica em branco (sem fonte) */
export const medir = (l: string, unidade: string, e: Extra = {}): P => ({ t: "NUMERO", l, op: { unidade, min: null, max: null }, ...e });
/** Medição com faixa: a fonte é obrigatória */
export const medirFaixa = (l: string, unidade: string, min: number | null, max: number | null, fonte: FonteId, e: Extra = {}): P =>
  ({ t: "NUMERO", l, op: { unidade, min, max }, fonte, ...e });

export const OBR = { obr: true } as const;

/** As perguntas na ordem, com chave, no formato do construtor */
export function montar(lista: readonly P[]): PerguntaBiblioteca[] {
  return lista.map((p, i) => ({
    chave: p.k ?? `q${i + 1}`,
    label: p.l,
    ...(p.d && { descricao: p.d }),
    tipo: TIPOS_PERGUNTA.find((t) => t.id === p.t)!.tipo,
    obrigatorio: !!p.obr,
    ordem: i + 1,
    ...(p.t === "SIM_NAO_ATENCAO" ? { opcoes: { atencao: true } } : p.op !== undefined ? { opcoes: p.op } : {}),
    ...(p.se && { condicao: { origem: p.se[0], operador: "IGUAL" as const, valor: p.se[1] } }),
    ...(p.fonte && { fonte: p.fonte }),
  }));
}

/* ───────── Rotina das preventivas ───────── */

export type Periodo = "M" | "T" | "S" | "A";
const ORDEM: readonly Periodo[] = ["M", "T", "S", "A"];
/** Itens que entram a partir da preventiva `de`; `ate` tira o item quando a mais completa traz a versão funda dele */
export interface Etapa { de: Periodo; ate?: Periodo; p: readonly P[] }
export const em = (de: Periodo, ...p: P[]): Etapa => ({ de, p });
export const emAte = (de: Periodo, ate: Periodo, ...p: P[]): Etapa => ({ de, ate, p });

export const daRotina = (rotina: readonly Etapa[], periodo: Periodo): P[] => {
  const n = ORDEM.indexOf(periodo);
  return rotina.filter((e) => ORDEM.indexOf(e.de) <= n && (!e.ate || n <= ORDEM.indexOf(e.ate))).flatMap((e) => e.p);
};
