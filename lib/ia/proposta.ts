/**
 * Frivo IA, Fase 5: a PROPOSTA que o chat mostra para confirmar (nível 2). Fica separada da assinatura
 * (lib/ia/acoes-token, que usa o crypto do Node) para a tela importar o tipo.
 *
 * Como as listas com link (lib/ia/lista), a proposta sai do RESULTADO da ferramenta, nunca do texto do modelo: o que a
 * tela mostra é o que o servidor montou e conferiu. O selo (`token`) não vai para o modelo.
 */

export type TipoAcaoTela = "criar_os" | "agendar_visita" | "criar_cobranca";

export interface PropostaIA {
  tipo: TipoAcaoTela;
  /** "Nova OS", "Agendar visita", "Nova cobrança" */
  titulo: string;
  /** O que vai ser gravado, linha a linha ("Cliente: …") */
  linhas: string[];
  /** O que a consulta achou e merece atenção (a agenda do técnico no dia, por exemplo) */
  avisos: string[];
  /** O selo do servidor: só com ele o Confirmar grava */
  token: string;
}

/** O que o Confirmar devolve e a conversa guarda */
export interface FeitoIA { texto: string; href?: string }

const MAX_PROPOSTAS = 2;
const TIPOS: readonly string[] = ["criar_os", "agendar_visita", "criar_cobranca"];
const textos = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max).map((x) => x.slice(0, 300)) : null;

export function propostaValida(v: unknown): PropostaIA | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const linhas = textos(p.linhas, 12);
  const avisos = textos(p.avisos ?? [], 4);
  if (typeof p.tipo !== "string" || !TIPOS.includes(p.tipo) || typeof p.titulo !== "string" || !p.titulo.trim()
    || typeof p.token !== "string" || !p.token || !linhas?.length || !avisos) return null;
  return { tipo: p.tipo as TipoAcaoTela, titulo: p.titulo.slice(0, 80), linhas, avisos, token: p.token };
}

/** As propostas dos resultados das ferramentas (a última de cada tipo; no máximo 2 por resposta) */
export function propostasDosResultados(resultados: unknown[]): PropostaIA[] {
  const porTipo = new Map<string, PropostaIA>();
  for (const r of resultados) {
    if (!r || typeof r !== "object") continue;
    const p = propostaValida((r as Record<string, unknown>).proposta);
    if (!p) continue;
    porTipo.delete(p.tipo);
    porTipo.set(p.tipo, p);
  }
  return [...porTipo.values()].slice(-MAX_PROPOSTAS);
}

/** O resultado como o modelo recebe: a proposta sem o selo (o modelo não precisa dele, e não o repete) */
export function semSelo(dados: unknown): unknown {
  if (!dados || typeof dados !== "object" || !("proposta" in dados)) return dados;
  const { proposta, ...resto } = dados as { proposta: unknown } & Record<string, unknown>;
  if (!proposta || typeof proposta !== "object") return dados;
  const { token: _token, ...semToken } = proposta as Record<string, unknown>;
  return { ...resto, proposta: { ...semToken, situacao: "aguardando confirmação na tela" } };
}
