/**
 * Formulários: as PERGUNTAS do construtor e como o técnico as responde (puro: construtor, app, relatório e testes).
 *
 * Sem SQL: o tipo continua o enum TipoCampo de sempre e o detalhe novo vai no `opcoes` (Json) do campo, que já existia:
 *  - Sim / Não / Atenção → SIM_NAO + `{ atencao: true }` (sem a chave, o Sim / Não de sempre)
 *  - Número com unidade e faixa esperada → NUMERO + `{ unidade, min, max }` (fora da faixa o app só ALERTA, como
 *    nas medições do checklist; não bloqueia)
 *  - Escolha → MULTIPLA_ESCOLHA + `["A", "B"]` (o formato antigo `{ opcoes: [...] }` continua sendo lido)
 * O campo que o construtor não mexeu volta para o servidor com o `opcoes` exatamente como veio (nada muda, nada versiona).
 */
import { avaliarFaixa, avisoFaixa, textoFaixa, type Faixa } from "@/lib/checklist/faixas";

export type TipoCampo = "TEXTO_CURTO" | "TEXTO_LONGO" | "NUMERO" | "SIM_NAO" | "MULTIPLA_ESCOLHA" | "DATA" | "FOTO" | "ASSINATURA";

/** O campo como o construtor e o app o veem (o mesmo do GET /api/formularios). */
export interface CampoPergunta { id?: string; label: string; /** Texto de ajuda da pergunta (modelo único, 22/12) */ descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes?: unknown; /** Os pontos de cada opção da escolha ({ "Opção": n }) */ pontos?: unknown }

/** A resposta "Atenção" (gravada assim, por extenso, como "Sim" e "Não") */
export const ATENCAO = "Atenção";

/* ───────── Leitura do `opcoes` ───────── */

const objeto = (o: unknown): Record<string, unknown> | null => (o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null);
const numero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Sim / Não com a terceira resposta "Atenção" */
export const comAtencao = (c: { tipo: string; opcoes?: unknown }) => c.tipo === "SIM_NAO" && objeto(c.opcoes)?.atencao === true;

/** Os botões do Sim / Não (com ou sem Atenção) */
export const respostasSimNao = (c: { tipo: string; opcoes?: unknown }) => (comAtencao(c) ? ["Sim", "Não", ATENCAO] : ["Sim", "Não"]);

/** As opções da escolha: `["A","B"]` (o de hoje) ou `{ opcoes: [...] }` (o antigo) */
export function opcoesDaEscolha(o: unknown): string[] {
  if (Array.isArray(o)) return o.map(String);
  const ob = objeto(o);
  return ob && Array.isArray(ob.opcoes) ? (ob.opcoes as unknown[]).map(String) : [];
}

export interface ConfigNumero { unidade: string; min: number | null; max: number | null }
/** Unidade e faixa esperada do número (vazio quando não tem) */
export function configNumero(o: unknown): ConfigNumero {
  const ob = objeto(o);
  return { unidade: typeof ob?.unidade === "string" ? ob.unidade.trim() : "", min: numero(ob?.min), max: numero(ob?.max) };
}
const faixaDe = (c: ConfigNumero): Faixa | null => (c.min === null && c.max === null ? null : { min: c.min, max: c.max });

/** "Esperado: 115–140 psi" (ou null sem faixa) */
export function textoEsperado(o: unknown): string | null {
  const c = configNumero(o);
  const t = textoFaixa(faixaDe(c), c.unidade || null);
  return t ? `Esperado: ${t}` : null;
}

/** "Acima do esperado (115–140 psi)" quando o valor digitado sai da faixa; null dentro dela, sem faixa ou sem número */
export function avisoDoNumero(o: unknown, valor: string): string | null {
  const v = valor.trim() === "" ? null : Number(valor.replace(",", "."));
  const c = configNumero(o);
  const f = faixaDe(c);
  return avisoFaixa(avaliarFaixa(v, f), f, c.unidade || null);
}

/** O `opcoes` gravado para o número: só o que foi preenchido; nada preenchido = null */
export function opcoesDoNumero(c: ConfigNumero): ConfigNumero | null {
  const unidade = c.unidade.trim();
  if (!unidade && c.min === null && c.max === null) return null;
  return { unidade, min: c.min, max: c.max };
}

/* ───────── Tipos de pergunta (o que o construtor oferece) ───────── */

export type TipoPergunta = "SIM_NAO_ATENCAO" | "SIM_NAO" | "TEXTO_CURTO" | "TEXTO_LONGO" | "NUMERO" | "MULTIPLA_ESCOLHA" | "FOTO" | "ASSINATURA" | "DATA";

interface DefTipo { id: TipoPergunta; rotulo: string; tipo: TipoCampo; essencial?: boolean; opcoes?: () => unknown }

/**
 * O painel "Tipos de perguntas" (os nomes do Field). Os essenciais vêm primeiro. A seleção de hoje (MULTIPLA_ESCOLHA)
 * aceita UMA opção no app, por isso o nome "Seleção única"; a múltipla seleção de verdade entra com os tipos novos.
 */
export const TIPOS_PERGUNTA: readonly DefTipo[] = [
  { id: "SIM_NAO_ATENCAO", rotulo: "Sim / Não / Atenção", tipo: "SIM_NAO", essencial: true, opcoes: () => ({ atencao: true }) },
  { id: "TEXTO_CURTO", rotulo: "Resposta curta", tipo: "TEXTO_CURTO", essencial: true },
  { id: "NUMERO", rotulo: "Numérica", tipo: "NUMERO", essencial: true },
  { id: "MULTIPLA_ESCOLHA", rotulo: "Seleção única", tipo: "MULTIPLA_ESCOLHA", essencial: true, opcoes: () => ["Opção 1", "Opção 2"] },
  { id: "FOTO", rotulo: "Imagem", tipo: "FOTO", essencial: true },
  { id: "ASSINATURA", rotulo: "Assinatura", tipo: "ASSINATURA", essencial: true },
  { id: "SIM_NAO", rotulo: "Sim / Não", tipo: "SIM_NAO" },
  { id: "TEXTO_LONGO", rotulo: "Resposta longa", tipo: "TEXTO_LONGO" },
  { id: "DATA", rotulo: "Data", tipo: "DATA" },
];

export const TIPOS_ESSENCIAIS = TIPOS_PERGUNTA.filter((t) => t.essencial);

/** O tipo de pergunta de um campo (SIM_NAO com Atenção é o "Sim / Não / Atenção") */
export function tipoDaPergunta(c: { tipo: string; opcoes?: unknown }): TipoPergunta {
  if (c.tipo === "SIM_NAO") return comAtencao(c) ? "SIM_NAO_ATENCAO" : "SIM_NAO";
  return (TIPOS_PERGUNTA.find((t) => t.id === c.tipo)?.id ?? "TEXTO_CURTO");
}

export const rotuloTipo = (c: { tipo: string; opcoes?: unknown }) => TIPOS_PERGUNTA.find((t) => t.id === tipoDaPergunta(c))!.rotulo;

/** Pergunta nova (um clique na paleta): texto em branco para o dono escrever */
export function novaPergunta(id: TipoPergunta, ordem: number, label = ""): CampoPergunta {
  const d = TIPOS_PERGUNTA.find((t) => t.id === id)!;
  return { label, tipo: d.tipo, obrigatorio: false, ordem, ...(d.opcoes && { opcoes: d.opcoes() }) };
}

/**
 * Troca o tipo da pergunta mantendo o que serve: escolha → escolha mantém as opções; número → número mantém a faixa.
 * Mudar de tipo uma pergunta já respondida gera uma versão nova dela no servidor (as respostas antigas ficam).
 */
export function trocarTipo(c: CampoPergunta, id: TipoPergunta): CampoPergunta {
  if (tipoDaPergunta(c) === id) return c;
  const d = TIPOS_PERGUNTA.find((t) => t.id === id)!;
  const { opcoes: _o, ...resto } = c;
  if (d.tipo === c.tipo && d.tipo !== "SIM_NAO") return c;
  return { ...resto, tipo: d.tipo, ...(d.opcoes ? { opcoes: d.opcoes() } : d.tipo === c.tipo ? {} : { opcoes: null }) };
}

/** Cópia da pergunta (sem id: nasce como pergunta nova) */
export const duplicarPergunta = (c: CampoPergunta): CampoPergunta => {
  const { id: _id, ...resto } = c;
  return { ...resto, opcoes: copiar(c.opcoes) };
};

const copiar = (o: unknown) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

/** A ordem 1..n na sequência da lista */
export const renumerar = <T extends { ordem: number }>(l: T[]): T[] => l.map((c, i) => (c.ordem === i + 1 ? c : { ...c, ordem: i + 1 }));

/** Move a pergunta de `de` para `para` (arrastar ou teclado) */
export function mover<T extends { ordem: number }>(l: T[], de: number, para: number): T[] {
  if (de === para || de < 0 || para < 0 || de >= l.length || para >= l.length) return l;
  const n = [...l];
  const [x] = n.splice(de, 1);
  n.splice(para, 0, x);
  return renumerar(n);
}

/** Problemas que travam o Salvar (o texto mostrado ao dono) */
export function problemaDaPergunta(c: CampoPergunta): string | null {
  if (c.tipo === "MULTIPLA_ESCOLHA" && opcoesDaEscolha(c.opcoes).filter((o) => o.trim()).length < 2) return "A seleção precisa de pelo menos duas opções.";
  if (c.tipo === "NUMERO") {
    const n = configNumero(c.opcoes);
    if (n.min !== null && n.max !== null && n.min > n.max) return "Na faixa esperada, o mínimo é maior que o máximo.";
  }
  return null;
}

/**
 * VO-13: o erro do Salvar quando nenhuma pergunta tem texto. As perguntas em branco são descartadas ao salvar;
 * se havia pergunta na tela e todas estão em branco, o pedido é escrever o texto, não "adicionar" outra.
 */
export function erroSemPerguntas(campos: readonly { label: string }[]): string | null {
  if (campos.some((c) => c.label.trim())) return null;
  if (campos.length === 0) return "Adicione pelo menos uma pergunta.";
  return campos.length === 1 ? "Escreva o texto da pergunta." : "Escreva o texto de pelo menos uma pergunta.";
}

/** Valor da resposta para leitura humana do Sim / Não (com Atenção) */
const SIM = ["sim", "true", "1", "yes"];
const ATENCAO_TEXTOS = ["atenção", "atencao"];
export function valorSimNao(resposta: string | null | undefined): "Sim" | "Não" | typeof ATENCAO {
  const v = (resposta ?? "").trim().toLowerCase();
  if (ATENCAO_TEXTOS.includes(v)) return ATENCAO;
  return SIM.includes(v) ? "Sim" : "Não";
}
