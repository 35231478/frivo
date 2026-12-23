/**
 * As condições das automações da conciliação (como no Conta Azul): até 10 por regra, cada uma com campo, operador e
 * valor. Todas precisam valer; numa condição de texto, vários textos separados por vírgula valem como "um deles".
 * Regra pura: a tela, o servidor e os testes usam as mesmas funções.
 */
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

export const MAX_CONDICOES = 10;
export const MAX_TEXTO_CONDICAO = 300;

export const CAMPOS_CONDICAO = ["DESCRICAO", "VALOR", "DOCUMENTO"] as const;
export type CampoCondicao = (typeof CAMPOS_CONDICAO)[number];
export const ROTULO_CAMPO_CONDICAO: Record<CampoCondicao, string> = {
  DESCRICAO: "Descrição do banco", VALOR: "Valor", DOCUMENTO: "Documento",
};

/** As regras de Importações olham também para quem emitiu (ou recebeu) o documento: o nome e o CNPJ/CPF */
export const CAMPOS_CONDICAO_DOCUMENTO = ["CONTRAPARTE", "DESCRICAO", "VALOR", "DOCUMENTO"] as const;
export type CampoCondicaoDocumento = (typeof CAMPOS_CONDICAO_DOCUMENTO)[number];
export const ROTULO_CONDICAO_DOCUMENTO: Record<CampoCondicaoDocumento, string> = {
  CONTRAPARTE: "Fornecedor ou cliente", DESCRICAO: "Descrição", VALOR: "Valor", DOCUMENTO: "Número do documento",
};

export const OPERADORES_TEXTO = ["CONTEM", "NAO_CONTEM", "COMECA", "IGUAL"] as const;
export const OPERADORES_VALOR = ["IGUAL", "MAIOR", "MENOR"] as const;
export type OperadorCondicao = (typeof OPERADORES_TEXTO)[number] | (typeof OPERADORES_VALOR)[number];
export const ROTULO_OPERADOR: Record<OperadorCondicao, string> = {
  CONTEM: "Contém", NAO_CONTEM: "Não contém", COMECA: "Começa com", IGUAL: "É igual a", MAIOR: "Maior que", MENOR: "Menor que",
};
export const operadoresDe = (campo: CampoCondicaoDocumento): readonly OperadorCondicao[] => (campo === "VALOR" ? OPERADORES_VALOR : OPERADORES_TEXTO);

export interface CondicaoAutomacao {
  /** CONTRAPARTE só existe nas regras de Importações */
  campo: CampoCondicaoDocumento;
  operador: OperadorCondicao;
  /** Texto: um ou mais, separados por vírgula. Valor: o número com ponto ("1250.00") */
  valor: string;
}

/** Sem acento, em maiúsculas, só letras e números (a pontuação vira espaço). Os números ficam: "PIX 4455" é "PIX 4455" */
export const textoDaRegra = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Os textos da condição: separados por vírgula, sem os vazios */
export const textosDaCondicao = (valor: string) => valor.split(",").map((t) => t.trim()).filter((t) => !!textoDaRegra(t));

/** O valor digitado ou gravado em centavos; null = não é um valor */
export function centavosDaCondicao(valor: string): number | null {
  const n = Number(valor);
  return valor.trim() && Number.isFinite(n) && n >= 0 ? cent(n) : null;
}

interface LinhaDaRegra {
  valor: number; descricao: string; documento?: string | null;
  /** Importações: o nome e o CNPJ/CPF (com e sem pontuação) de quem está no documento */
  contraparte?: string | null;
}

export function condicaoVale(c: CondicaoAutomacao, linha: LinhaDaRegra): boolean {
  if (c.campo === "VALOR") {
    const quanto = centavosDaCondicao(c.valor), v = Math.abs(cent(linha.valor));
    if (quanto === null) return false;
    return c.operador === "MAIOR" ? v > quanto : c.operador === "MENOR" ? v < quanto : v === quanto;
  }
  const textos = textosDaCondicao(c.valor).map(textoDaRegra);
  if (!textos.length) return false;
  const alvo = textoDaRegra(c.campo === "DOCUMENTO" ? linha.documento ?? "" : c.campo === "CONTRAPARTE" ? linha.contraparte ?? "" : linha.descricao);
  if (c.operador === "NAO_CONTEM") return !textos.some((t) => alvo.includes(t));
  return textos.some((t) => (c.operador === "IGUAL" ? alvo === t : c.operador === "COMECA" ? alvo.startsWith(t) : alvo.includes(t)));
}

/** O que falta em cada condição, pela posição; vazio = todas servem */
export function errosDasCondicoes(condicoes: readonly CondicaoAutomacao[]): Record<number, string> {
  const erros: Record<number, string> = {};
  condicoes.forEach((c, i) => {
    if (c.campo === "VALOR") { if (centavosDaCondicao(c.valor) === null) erros[i] = "Informe o valor."; }
    else if (!textosDaCondicao(c.valor).length) erros[i] = "Informe o texto.";
  });
  return erros;
}

/** O que veio do banco (JSON) ou do corpo da rota: só as condições que fazem sentido, no máximo 10 */
export function lerCondicoes(v: unknown, campos: readonly CampoCondicaoDocumento[] = CAMPOS_CONDICAO_DOCUMENTO): CondicaoAutomacao[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): CondicaoAutomacao[] => {
    const c = x as Partial<CondicaoAutomacao> | null;
    if (!c || !(campos as readonly string[]).includes(c.campo ?? "") || typeof c.valor !== "string") return [];
    const operador = c.operador as OperadorCondicao;
    if (!operadoresDe(c.campo!).includes(operador)) return [];
    return [{ campo: c.campo!, operador, valor: c.valor.trim().slice(0, MAX_TEXTO_CONDICAO) }];
  }).slice(0, MAX_CONDICOES);
}

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** "Descrição do banco contém posto ou shell"; "Valor maior que R$ 100,00" */
export function condicaoPorExtenso(c: CondicaoAutomacao, rotulos: Partial<Record<CampoCondicaoDocumento, string>> = ROTULO_CAMPO_CONDICAO): string {
  const valor = c.campo === "VALOR" ? reais(centavosDaCondicao(c.valor) ?? 0) : textosDaCondicao(c.valor).join(" ou ");
  return `${rotulos[c.campo] ?? ROTULO_CONDICAO_DOCUMENTO[c.campo]} ${ROTULO_OPERADOR[c.operador].toLowerCase()} ${valor}`;
}

/** Os mesmos atalhos, para os documentos de Importações (pelo nome de quem emitiu) */
export const MODELOS_AUTOMACAO_DOCUMENTO = [
  { id: "energia", titulo: "Energia e água", texto: "A conta de luz ou de água já vem com a categoria.", tipo: "DESPESA", nome: "Energia e água", valor: "energia, saneamento, águas" },
  { id: "telefone", titulo: "Telefone e internet", texto: "A fatura da operadora vira despesa de telefonia.", tipo: "DESPESA", nome: "Telefone e internet", valor: "telecom, telefônica, claro, tim" },
  { id: "contador", titulo: "Contabilidade", texto: "O boleto do escritório vira despesa de contabilidade.", tipo: "DESPESA", nome: "Contabilidade", valor: "contabil, contabilidade" },
] as const;

/** As três situações comuns da tela sem nenhuma automação: cada uma abre a regra já começada */
export const MODELOS_AUTOMACAO = [
  { id: "tarifa", titulo: "Tarifas do banco", texto: "Tarifa, cesta e manutenção de conta viram despesa.", tipo: "DESPESA", nome: "Tarifas do banco", valor: "tarifa, cesta, manutenção de conta" },
  { id: "combustivel", titulo: "Combustível da frota", texto: "Compra em posto vira despesa de combustível.", tipo: "DESPESA", nome: "Combustível", valor: "posto, combustível" },
  { id: "rendimento", titulo: "Rendimento de aplicação", texto: "Rendimento e juros da conta viram receita.", tipo: "RECEITA", nome: "Rendimento de aplicação", valor: "rendimento, rend pago, juros" },
] as const;
