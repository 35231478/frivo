/**
 * Fase 8 — a lista do que custa: os ITENS (o que a tela mostra por empresa) e os PREÇOS (o que o dono do Frivo
 * cadastra). Um item pode usar mais de um preço (a Frivo IA paga entrada, saída e cache em tokens).
 *
 * Preço sem fonte nasce vazio ("A definir"). Só os tokens do modelo têm valor de partida, porque têm fonte: a tabela
 * de preços da Anthropic, a mesma que o Frivo já usa para gravar o custo de cada pergunta (lib/ia/assistente.ts).
 *
 * De onde vem cada número (levantamento da Fase 8, no PR):
 *  - Frivo IA: ia_uso (chat, orçamento, resumo da OS, app do técnico), sem a leitura de documento nem a de edital;
 *  - Leitura de documento e foto: ia_uso do "Ler documento" da despesa + uso_servicos_frivo da etiqueta, placa e CRLV;
 *  - Transcrição de voz: feita no aparelho (reconhecimento de voz do navegador), sem serviço pago;
 *  - Leitura de edital: ia_uso com origem "licitacao-edital" (Licitações, PR 1351). O PDF inteiro vai ao modelo num
 *    pedido só: é o uso mais caro por vez (centenas de milhares de tokens), por isso fica em item próprio;
 *  - Armazenamento: soma do tamanho dos arquivos guardados (fotos, anexos, PDFs, documentos), até o fim do mês;
 *  - E-mails: os do Frivo (aviso do teste, chave do Frivo) e os da empresa (chave do Resend da própria empresa);
 *  - WhatsApp: mensagens enviadas pela conta da Meta da própria empresa (a Meta cobra a empresa);
 *  - Notas fiscais e notas recebidas: PlugNotas com o token do Frivo, em produção;
 *  - Consulta de CNPJ e CEP: serviços públicos gratuitos;
 *  - Banco de dados: o plano é um valor fixo por mês, dividido igualmente entre as empresas ativas.
 */
import { PRECOS_MODELO_IA } from "@/lib/ia/precos";
import type { Moeda, Preco } from "@/lib/custos/calculo";

export interface DefPreco {
  chave: string;
  nome: string;
  /** "por milhão de tokens", "por GB guardado no mês"... */
  unidade: string;
  porUnidades: number;
  moeda: Moeda;
  /** Valor de partida (só com fonte); null = A definir */
  padrao: number | null;
  fontePadrao: string | null;
}

const FONTE_ANTHROPIC = "Tabela de preços da Anthropic, a mesma do custo gravado em cada uso da Frivo IA";
const MODELO = PRECOS_MODELO_IA;

export const PRECOS: DefPreco[] = [
  { chave: "ia-entrada", nome: "IA: texto enviado", unidade: "por milhão de tokens", porUnidades: 1_000_000, moeda: "USD", padrao: MODELO.entrada, fontePadrao: FONTE_ANTHROPIC },
  { chave: "ia-saida", nome: "IA: texto respondido", unidade: "por milhão de tokens", porUnidades: 1_000_000, moeda: "USD", padrao: MODELO.saida, fontePadrao: FONTE_ANTHROPIC },
  { chave: "ia-cache-leitura", nome: "IA: instruções reaproveitadas", unidade: "por milhão de tokens", porUnidades: 1_000_000, moeda: "USD", padrao: MODELO.cacheLeitura, fontePadrao: FONTE_ANTHROPIC },
  { chave: "ia-cache-escrita", nome: "IA: instruções guardadas", unidade: "por milhão de tokens", porUnidades: 1_000_000, moeda: "USD", padrao: MODELO.cacheEscrita, fontePadrao: FONTE_ANTHROPIC },
  { chave: "armazenamento-gb", nome: "Armazenamento de arquivos", unidade: "por GB guardado no mês", porUnidades: 1, moeda: "USD", padrao: null, fontePadrao: null },
  { chave: "email-frivo", nome: "E-mail do Frivo", unidade: "por e-mail", porUnidades: 1, moeda: "USD", padrao: null, fontePadrao: null },
  { chave: "nota-enviada", nome: "Nota fiscal enviada", unidade: "por nota", porUnidades: 1, moeda: "BRL", padrao: null, fontePadrao: null },
  { chave: "nota-recebida", nome: "Nota recebida baixada", unidade: "por nota", porUnidades: 1, moeda: "BRL", padrao: null, fontePadrao: null },
  { chave: "banco-mes", nome: "Banco de dados", unidade: "por mês, o plano todo", porUnidades: 1, moeda: "USD", padrao: null, fontePadrao: null },
];

export const PRECO_POR_CHAVE = new Map(PRECOS.map((p) => [p.chave, p]));

export type ChaveItem =
  | "ia" | "leitura" | "transcricao" | "edital" | "armazenamento" | "email-frivo" | "email-empresa"
  | "whatsapp" | "notas" | "notas-recebidas" | "consultas" | "banco";

export interface DefItem {
  chave: ChaveItem;
  nome: string;
  /** A unidade do número que a tela mostra */
  unidade: string;
  /** Fora do custo do Frivo, com o motivo (vai para a ⓘ) */
  fora?: "empresa" | "gratis";
  motivo?: string;
}

export const ITENS: DefItem[] = [
  { chave: "ia", nome: "Frivo IA", unidade: "usos" },
  { chave: "leitura", nome: "Leitura de documento e foto", unidade: "leituras" },
  { chave: "transcricao", nome: "Transcrição de voz", unidade: "", fora: "gratis", motivo: "Feita no próprio aparelho, sem serviço pago." },
  { chave: "edital", nome: "Leitura de edital", unidade: "leituras" },
  { chave: "armazenamento", nome: "Armazenamento de fotos e arquivos", unidade: "GB" },
  { chave: "email-frivo", nome: "E-mails do Frivo", unidade: "e-mails" },
  { chave: "email-empresa", nome: "E-mails da empresa", unidade: "e-mails", fora: "empresa", motivo: "Saem pela conta do Resend da própria empresa." },
  { chave: "whatsapp", nome: "WhatsApp", unidade: "mensagens", fora: "empresa", motivo: "Saem pela conta da Meta da própria empresa, que paga as conversas." },
  { chave: "notas", nome: "Notas fiscais", unidade: "notas" },
  { chave: "notas-recebidas", nome: "Notas recebidas", unidade: "notas" },
  { chave: "consultas", nome: "Consulta de CNPJ e CEP", unidade: "", fora: "gratis", motivo: "Serviços públicos gratuitos." },
  { chave: "banco", nome: "Banco de dados", unidade: "parte do plano" },
];

export const ITEM_POR_CHAVE = new Map(ITENS.map((i) => [i.chave, i]));

/** Os preços em vigor: o que o dono salvou, senão o valor de partida (só os que têm fonte), senão A definir */
export function precosEmVigor(salvos: { item: string; valor: number | null; moeda: string }[]): Record<string, Preco> {
  const porChave = new Map(salvos.map((s) => [s.item, s]));
  const r: Record<string, Preco> = {};
  for (const d of PRECOS) {
    const s = porChave.get(d.chave);
    r[d.chave] = s
      ? { valor: s.valor, moeda: s.moeda === "BRL" ? "BRL" : "USD", porUnidades: d.porUnidades }
      : { valor: d.padrao, moeda: d.moeda, porUnidades: d.porUnidades };
  }
  return r;
}

/** Tokens de uma leitura ou de um uso da IA: as quatro partes do preço */
export interface Tokens { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number }
export const partesDosTokens = (t: Tokens) => [
  { preco: "ia-entrada", quantidade: t.entrada },
  { preco: "ia-saida", quantidade: t.saida },
  { preco: "ia-cache-leitura", quantidade: t.cacheLeitura },
  { preco: "ia-cache-escrita", quantidade: t.cacheEscrita },
];

/** O começo da pergunta gravada em ia_uso pelo "Ler documento" da despesa (app/api/contas-pagar/ler-documento) */
export const PREFIXO_LER_DOCUMENTO = "[contas a pagar] ler documento";

/** A origem que a leitura do edital (Licitações, PR 1351) grava em ia_uso */
export const ORIGEM_EDITAL = "licitacao-edital";
