/**
 * Formulários: as PERGUNTAS do construtor e como o técnico as responde (puro: construtor, app, relatório e testes).
 *
 * Sem SQL: o tipo continua o enum TipoCampo de sempre e o detalhe novo vai no `opcoes` (Json) do campo, que já existia:
 *  - Sim / Não / Atenção → SIM_NAO + `{ atencao: true }` (sem a chave, o Sim / Não de sempre)
 *  - Número com unidade e faixa esperada → NUMERO + `{ unidade, min, max }` (fora da faixa o app só ALERTA, como
 *    nas medições do checklist; não bloqueia)
 *  - Seleção (única, múltipla ou lista) → SELECAO_UNICA, MULTIPLA_ESCOLHA ou LISTA + `["A", "B"]` (o formato antigo
 *    `{ opcoes: [...] }` continua sendo lido). A múltipla seleção grava a resposta como lista JSON (`["A","C"]`).
 * O campo que o construtor não mexeu volta para o servidor com o `opcoes` exatamente como veio (nada muda, nada versiona).
 */
import { avaliarFaixa, avisoFaixa, textoFaixa, type Faixa } from "@/lib/checklist/faixas";

export type TipoCampo =
  | "TEXTO_CURTO" | "TEXTO_LONGO" | "NUMERO" | "SIM_NAO" | "MULTIPLA_ESCOLHA" | "SELECAO_UNICA" | "LISTA" | "DATA" | "HORA"
  | "FOTO" | "MULTIPLAS_IMAGENS" | "ASSINATURA" | "TELEFONE" | "MOEDA" | "EMAIL" | "DOCUMENTO";

export type OperadorCondicao = "IGUAL" | "DIFERENTE";
/** A pergunta só aparece quando a resposta de `origem` é (ou não é) `valor`. `origem` é a chave da outra pergunta. */
export interface CondicaoPergunta { origem: string; operador: OperadorCondicao; valor: string }

/** O campo como o construtor e o app o veem (o mesmo do GET /api/formularios). */
export interface CampoPergunta {
  id?: string; label: string; /** Texto de ajuda da pergunta (modelo único, 22/12) */ descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes?: unknown;
  /** Os pontos de cada opção da escolha ({ "Opção": n }) */ pontos?: unknown;
  /** Chave da pergunta na tela (o id, ou uma chave provisória da pergunta nova): é o que a condição de outra aponta */
  chave?: string;
  condicao?: CondicaoPergunta | null;
}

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

export type TipoPergunta =
  | "TEXTO_CURTO" | "TEXTO_LONGO" | "NUMERO" | "MULTIPLA_ESCOLHA" | "SELECAO_UNICA" | "LISTA" | "DATA" | "HORA" | "ASSINATURA"
  | "FOTO" | "MULTIPLAS_IMAGENS" | "TELEFONE" | "MOEDA" | "EMAIL" | "DOCUMENTO" | "SIM_NAO" | "SIM_NAO_ATENCAO";

interface DefTipo { id: TipoPergunta; rotulo: string; tipo: TipoCampo; essencial?: boolean; opcoes?: () => unknown }

const DUAS_OPCOES = () => ["Opção 1", "Opção 2"];

/**
 * O painel "Tipos de perguntas": os 15 tipos do Field, na ordem dele, e os dois do Frivo (Sim / Não e
 * Sim / Não / Atenção). MULTIPLA_ESCOLHA é a múltipla seleção (várias opções marcadas); SELECAO_UNICA e LISTA aceitam uma.
 */
export const TIPOS_PERGUNTA: readonly DefTipo[] = [
  { id: "TEXTO_CURTO", rotulo: "Resposta curta", tipo: "TEXTO_CURTO", essencial: true },
  { id: "TEXTO_LONGO", rotulo: "Resposta longa", tipo: "TEXTO_LONGO" },
  { id: "NUMERO", rotulo: "Numérica", tipo: "NUMERO", essencial: true },
  { id: "MULTIPLA_ESCOLHA", rotulo: "Múltipla seleção", tipo: "MULTIPLA_ESCOLHA", opcoes: DUAS_OPCOES },
  { id: "SELECAO_UNICA", rotulo: "Seleção única", tipo: "SELECAO_UNICA", essencial: true, opcoes: DUAS_OPCOES },
  { id: "LISTA", rotulo: "Lista", tipo: "LISTA", opcoes: DUAS_OPCOES },
  { id: "DATA", rotulo: "Data", tipo: "DATA" },
  { id: "HORA", rotulo: "Hora", tipo: "HORA" },
  { id: "ASSINATURA", rotulo: "Assinatura", tipo: "ASSINATURA", essencial: true },
  { id: "FOTO", rotulo: "Imagem", tipo: "FOTO", essencial: true },
  { id: "MULTIPLAS_IMAGENS", rotulo: "Múltiplas imagens", tipo: "MULTIPLAS_IMAGENS" },
  { id: "TELEFONE", rotulo: "Telefone", tipo: "TELEFONE" },
  { id: "MOEDA", rotulo: "Moeda", tipo: "MOEDA" },
  { id: "EMAIL", rotulo: "E-mail", tipo: "EMAIL" },
  { id: "DOCUMENTO", rotulo: "Documento", tipo: "DOCUMENTO" },
  { id: "SIM_NAO", rotulo: "Sim / Não", tipo: "SIM_NAO" },
  { id: "SIM_NAO_ATENCAO", rotulo: "Sim / Não / Atenção", tipo: "SIM_NAO", essencial: true, opcoes: () => ({ atencao: true }) },
];

export const TIPOS_ESSENCIAIS = TIPOS_PERGUNTA.filter((t) => t.essencial);

/** Os tipos que o formulário grava (a API recusa os outros do enum, que são do checklist de equipamento) */
export const TIPOS_CAMPO_FORMULARIO = [...new Set(TIPOS_PERGUNTA.map((t) => t.tipo))] as TipoCampo[];

/** Tipos com lista de opções */
const TIPOS_ESCOLHA = new Set<string>(["MULTIPLA_ESCOLHA", "SELECAO_UNICA", "LISTA"]);
export const ehEscolha = (tipo: string) => TIPOS_ESCOLHA.has(tipo);
/** Tipos que podem ser a origem de uma condição (a resposta é uma das opções) */
export const podeSerOrigem = (c: { tipo: string }) => ehEscolha(c.tipo) || c.tipo === "SIM_NAO";
/** As respostas possíveis de uma pergunta que pode ser origem de condição */
export const respostasPossiveis = (c: { tipo: string; opcoes?: unknown }): string[] =>
  c.tipo === "SIM_NAO" ? respostasSimNao(c) : ehEscolha(c.tipo) ? opcoesDaEscolha(c.opcoes).filter((o) => o.trim()) : [];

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
  // seleção → seleção: mantém as opções e os pontos
  if (ehEscolha(c.tipo) && ehEscolha(d.tipo)) return { ...c, tipo: d.tipo };
  return { ...resto, tipo: d.tipo, ...(d.opcoes ? { opcoes: d.opcoes() } : d.tipo === c.tipo ? {} : { opcoes: null }) };
}

/** Cópia da pergunta (sem id: nasce como pergunta nova) */
export const duplicarPergunta = (c: CampoPergunta): CampoPergunta => {
  const { id: _id, chave: _c, ...resto } = c;
  return { ...resto, opcoes: copiar(c.opcoes), condicao: c.condicao ? { ...c.condicao } : c.condicao };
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
  if (ehEscolha(c.tipo) && opcoesDaEscolha(c.opcoes).filter((o) => o.trim()).length < 2) return "A seleção precisa de pelo menos duas opções.";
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

/* ───────── Respostas dos tipos novos ───────── */

/** As opções marcadas da múltipla seleção (gravada como lista JSON; texto solto vale como uma opção) */
export function valoresMultiplos(resposta: string | null | undefined): string[] {
  const v = (resposta ?? "").trim();
  if (!v) return [];
  if (v.startsWith("[")) { try { const a = JSON.parse(v); if (Array.isArray(a)) return a.map(String).filter((x) => x.trim()); } catch { /* texto */ } }
  return [v];
}
/** Grava a múltipla seleção: lista JSON, ou vazio quando nada está marcado */
export const gravarMultiplos = (l: readonly string[]) => (l.length ? JSON.stringify(l) : "");

/** As imagens da "Múltiplas imagens" (lista JSON de dataUrl no arquivoUrl) */
export function imagensDaResposta(arquivoUrl: string | null | undefined): string[] {
  const v = (arquivoUrl ?? "").trim();
  if (!v.startsWith("[")) return v ? [v] : [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string" && !!x) : []; } catch { return []; }
}
/** Até 6 imagens por pergunta: o envio leva todas juntas e precisa caber no limite do servidor (4,5 MB) */
export const MAX_IMAGENS_PERGUNTA = 6;
/** Documento: até 3 MB (em base64 passa de 4 MB, perto do limite do envio) */
export const MAX_DOCUMENTO_PERGUNTA = 3 * 1024 * 1024;
export const textoQuantasImagens = (n: number) => (n === 1 ? "1 imagem" : `${n} imagens`);

/** Telefone com DDD: (11) 98765-4321 ou (11) 3456-7890; null quando não tem 10 ou 11 dígitos */
export function formatarTelefone(v: string): string | null {
  const d = v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return null;
}
export const MSG_TELEFONE = "Informe o telefone com DDD (10 ou 11 dígitos).";

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailValido = (v: string) => RE_EMAIL.test(v.trim());
export const MSG_EMAIL = "Informe um e-mail válido.";

export const horaValida = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim());
export const MSG_HORA = "Informe a hora no formato hh:mm.";

/** "1.234,5" ou "1234.50" → 1234.5; null quando não é valor */
export function lerMoeda(v: string): number | null {
  let t = v.replace(/[R$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? Math.round(n * 100) / 100 : null;
}
/** R$ 1.234,50 */
export const formatarMoeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
export const MSG_MOEDA = "Informe um valor em reais.";

/**
 * Confere a resposta de texto de um tipo novo e devolve o texto a gravar (já formatado) ou o erro.
 * Vazio sempre vale (apagar a resposta). Usado pelo app e pela API.
 */
export function normalizarResposta(tipo: string, v: string): { ok: true; valor: string } | { ok: false; erro: string } {
  const t = v.trim();
  if (!t) return { ok: true, valor: "" };
  if (tipo === "TELEFONE") { const f = formatarTelefone(t); return f ? { ok: true, valor: f } : { ok: false, erro: MSG_TELEFONE }; }
  if (tipo === "EMAIL") return emailValido(t) ? { ok: true, valor: t.toLowerCase() } : { ok: false, erro: MSG_EMAIL };
  if (tipo === "HORA") return horaValida(t) ? { ok: true, valor: t } : { ok: false, erro: MSG_HORA };
  if (tipo === "MOEDA") { const n = lerMoeda(t); return n === null ? { ok: false, erro: MSG_MOEDA } : { ok: true, valor: formatarMoeda(n) }; }
  return { ok: true, valor: v };
}

/* ───────── Condição ───────── */

export const ROTULO_OPERADOR: Record<OperadorCondicao, string> = { IGUAL: "Igual", DIFERENTE: "Diferente" };

/**
 * A pergunta aparece? Sem condição, sempre. Com condição, só quando a pergunta de origem aparece e já tem resposta:
 * IGUAL = a resposta é o valor (na múltipla seleção, o valor está entre as marcadas); DIFERENTE = não é.
 * `campos` dá a origem pela chave; o ciclo (A depende de B que depende de A) esconde as duas.
 */
export function perguntaVisivel(
  c: { condicao?: CondicaoPergunta | null },
  campos: ReadonlyMap<string, { tipo: string; condicao?: CondicaoPergunta | null }>,
  resposta: (chave: string) => string | null | undefined,
  vistos: ReadonlySet<string> = new Set(),
): boolean {
  const cond = c.condicao;
  if (!cond) return true;
  const origem = campos.get(cond.origem);
  if (!origem || vistos.has(cond.origem)) return false;
  if (!perguntaVisivel(origem, campos, resposta, new Set([...vistos, cond.origem]))) return false;
  const r = resposta(cond.origem);
  const marcadas = origem.tipo === "MULTIPLA_ESCOLHA" ? valoresMultiplos(r) : (r ?? "").trim() ? [origem.tipo === "SIM_NAO" ? valorSimNao(r) : (r ?? "").trim()] : [];
  if (!marcadas.length) return false;
  const igual = marcadas.includes(cond.valor);
  return cond.operador === "IGUAL" ? igual : !igual;
}

/**
 * Problema da condição no construtor (trava o Salvar): a origem precisa ser uma pergunta de seleção ANTERIOR e a
 * resposta escolhida precisa existir nela.
 */
export function problemaDaCondicao(c: CampoPergunta, indice: number, lista: readonly (CampoPergunta & { _k?: string })[]): string | null {
  const cond = c.condicao;
  if (!cond) return null;
  // a chave da pergunta na tela (_k) ou a do envio
  const i = lista.findIndex((x) => (x._k ?? x.chave) === cond.origem);
  if (i < 0) return "Escolha a pergunta da condição.";
  if (i >= indice) return "A condição precisa usar uma pergunta anterior.";
  if (!podeSerOrigem(lista[i])) return "A condição precisa usar uma pergunta de seleção ou Sim / Não.";
  if (!cond.valor || !respostasPossiveis(lista[i]).includes(cond.valor)) return "Escolha a resposta da condição.";
  return null;
}

/** A condição gravada (a 1ª de `condicoes`, como a API devolve) no formato do construtor e do app */
export function condicaoDoCampo(c: { condicoes?: { campoOrigemId: string; operador: string; valor: string }[] | null }): CondicaoPergunta | null {
  const x = c.condicoes?.[0];
  return x ? { origem: x.campoOrigemId, operador: x.operador === "DIFERENTE" ? "DIFERENTE" : "IGUAL", valor: x.valor } : null;
}

/** As perguntas que aparecem agora (as condições avaliadas com as respostas dadas), na ordem recebida */
export function camposVisiveis<T extends { id: string; tipo: string; condicao?: CondicaoPergunta | null }>(
  campos: readonly T[], respostas: Readonly<Record<string, { resposta: string | null } | undefined>>,
): T[] {
  const porId = new Map(campos.map((c) => [c.id, c]));
  return campos.filter((c) => perguntaVisivel(c, porId, (k) => respostas[k]?.resposta));
}

/** Quantas perguntas à vista já têm resposta (texto ou arquivo) */
export function progressoDoFormulario(f: {
  campos: readonly { id: string; tipo: string; condicao?: CondicaoPergunta | null }[];
  respostas: Readonly<Record<string, { resposta: string | null; arquivoUrl?: string | null } | undefined>>;
}): { feitas: number; total: number } {
  const visiveis = camposVisiveis(f.campos, f.respostas);
  return { feitas: visiveis.filter((c) => !!((f.respostas[c.id]?.resposta ?? "").trim() || f.respostas[c.id]?.arquivoUrl)).length, total: visiveis.length };
}
