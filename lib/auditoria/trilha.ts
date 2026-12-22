/**
 * A trilha das ações sensíveis que não têm histórico próprio (perfil, usuário, preço, comissão, folha, fatura, nota,
 * exportação…): quem, quando, antes e depois. Mora em empresa_eventos, a trilha da empresa que já existe, e aparece no
 * Financeiro › Histórico (lib/financeiro/historico). O que já tem histórico próprio (OS, orçamento, contrato, cliente,
 * equipamento, receita, despesa) continua nele.
 *
 * Aqui ficam as regras puras: os grupos (com a permissão de quem lê cada um), o texto gravado e a diferença de campos.
 * O detalhe é texto: a 1ª linha é a ação; as outras, o que mudou ("Campo: antes → depois").
 */
import { formatarMoeda } from "@/lib/utils";
import { SECOES, rotuloPermissao, type Acao, type Permissoes } from "@/lib/permissoes";

/** Cada grupo e a permissão que a tela pede para mostrar: a mesma de quem vê o assunto na tela dele */
export const GRUPOS_TRILHA = {
  ACESSO: ["configuracoes", "gerenciar"],
  PRECO: ["configuracoes", "gerenciar"],
  CADASTRO: ["configuracoes", "gerenciar"],
  EXPORTACAO: ["configuracoes", "gerenciar"],
  COMISSAO: ["desempenho", "gerenciar"],
  FOLHA: ["financeiro", "folha"],
  FATURA: ["financeiro", "medicoes"],
  NOTA: ["financeiro", "fiscal"],
  DESPESA: ["financeiro", "visualizar"],
  EQUIPE: ["equipes", "gerenciar"],
  VEICULO: ["veiculos", "gerenciar"],
  CLIENTE: ["clientes", "visualizar"],
  CONTRATO: ["contratos", "visualizar"],
  ORCAMENTO: ["orcamentos", "visualizar"],
  LICITACAO: ["licitacao", "visualizar"],
  DOCUMENTO: ["documentosEmpresa", "visualizar"],
  PMOC: ["pmoc", "visualizar"],
} as const satisfies Record<string, readonly [string, Acao]>;
export type GrupoTrilha = keyof typeof GRUPOS_TRILHA;

const PREFIXO = "TRILHA_";
export const tipoDoGrupo = (g: GrupoTrilha) => `${PREFIXO}${g}`;
/** O preço de tabela alterado na fatura (lib/precos/trava-tabela-server) já era gravado aqui, com o texto dele */
const TIPO_PRECO_NA_FATURA = "PRECO_TABELA_FATURA";

/** O grupo de um evento gravado; null = não é desta trilha (ex.: os dados da empresa editados pelo dono do Frivo) */
export function grupoDoTipo(tipo: string): GrupoTrilha | null {
  if (tipo === TIPO_PRECO_NA_FATURA) return "FATURA";
  const g = tipo.startsWith(PREFIXO) ? tipo.slice(PREFIXO.length) : "";
  return g in GRUPOS_TRILHA ? (g as GrupoTrilha) : null;
}

/** Os tipos que a pessoa pode ler: os dos grupos com a permissão dela */
export function tiposVisiveis(tem: (modulo: string, acao: Acao) => boolean): string[] {
  const grupos = (Object.keys(GRUPOS_TRILHA) as GrupoTrilha[]).filter((g) => tem(GRUPOS_TRILHA[g][0], GRUPOS_TRILHA[g][1]));
  return [...grupos.map(tipoDoGrupo), ...(grupos.includes("FATURA") ? [TIPO_PRECO_NA_FATURA] : [])];
}

const MAX_MUDANCAS = 60;
const MAX_VALOR = 80;
const limpo = (s: string) => s.replace(/\s+/g, " ").trim();
const cortado = (s: string) => (s.length > MAX_VALOR ? `${s.slice(0, MAX_VALOR - 1)}…` : s);

/** "Excluiu o produto “Gás R410A”" + uma linha por mudança */
export function textoDaTrilha(acao: string, nome?: string | null, mudancas: readonly string[] = []): string {
  const m = mudancas.map(limpo).filter(Boolean);
  const resto = m.length - MAX_MUDANCAS;
  const n = limpo(nome ?? "");
  return [n ? `${acao} “${n}”` : acao, ...m.slice(0, MAX_MUDANCAS), ...(resto > 0 ? [`e mais ${resto}`] : [])].join("\n");
}

/** O evento gravado, de volta em ação e detalhe */
export function lerTrilha(tipo: string, detalhe: string | null): { acao: string; mudancas: string[] } {
  if (tipo === TIPO_PRECO_NA_FATURA) return { acao: "Alterou o preço de tabela na fatura", mudancas: detalhe ? [detalhe] : [] };
  const [acao, ...resto] = (detalhe ?? "").split("\n");
  return { acao, mudancas: resto };
}

/* ───────── antes → depois ───────── */
export type FormatoTrilha = "texto" | "moeda" | "percentual" | "data" | "simnao";
const numero = (v: unknown) => Math.round(Number(v) * 10000) / 10000;

export function valorDaTrilha(v: unknown, formato: FormatoTrilha = "texto"): string {
  if (v === null || v === undefined || v === "") return "—";
  if (formato === "simnao" || typeof v === "boolean") return v ? "Sim" : "Não";
  if (formato === "moeda") return formatarMoeda(Number(v));
  if (formato === "percentual") return `${numero(v).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
  if (formato === "data" || v instanceof Date) return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10).split("-").reverse().join("/");
  if (typeof v === "number" || (typeof v === "object" && Number.isFinite(Number(v)))) return numero(v).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
  return cortado(limpo(String(v)));
}

/** "Campo: antes → depois"; igual = null */
export function mudou(rotulo: string, antes: unknown, depois: unknown, formato: FormatoTrilha = "texto"): string | null {
  const bruto = (v: unknown) => (typeof v === "string" ? limpo(v) : v);
  const a = valorDaTrilha(antes, formato), d = valorDaTrilha(depois, formato);
  if (a !== d) return `${rotulo}: ${a} → ${d}`;
  // Texto longo que só muda depois do corte: diz que mudou
  return typeof antes === "string" && typeof depois === "string" && bruto(antes) !== bruto(depois) ? `${rotulo} alterado` : null;
}

export interface CampoTrilha { key: string; label: string; formato?: FormatoTrilha }
/** O que mudou entre dois registros, nos campos pedidos */
export function diferencas(campos: readonly CampoTrilha[], antes: Record<string, unknown>, depois: Record<string, unknown>): string[] {
  return campos.map((c) => mudou(c.label, antes[c.key], depois[c.key], c.formato)).filter((x): x is string => !!x);
}

/** As permissões ligadas e desligadas de um perfil, com o nome da tela */
export function diferencaDePermissoes(antes: unknown, depois: unknown): string[] {
  const a = (antes ?? {}) as Permissoes, d = (depois ?? {}) as Permissoes;
  const saida: string[] = [];
  for (const m of SECOES.flatMap((s) => s.modulos)) for (const acao of m.acoes) {
    const era = !!a[m.id]?.[acao], ficou = !!d[m.id]?.[acao];
    if (era !== ficou) saida.push(`${rotuloPermissao([m.id, acao])}: ${era ? "ligada" : "desligada"} → ${ficou ? "ligada" : "desligada"}`);
  }
  return saida;
}

interface ItemDeTabela {
  servicoId?: unknown; produtoId?: unknown; tipoPreco?: unknown; valorFixo?: unknown; descontoPercent?: unknown; bloqueado?: unknown;
  servico?: { nome?: string } | null; produto?: { nome?: string } | null;
}
const precoDoItem = (i: ItemDeTabela) =>
  (i.tipoPreco === "DESCONTO_PERCENTUAL" ? `desconto de ${valorDaTrilha(i.descontoPercent ?? 0, "percentual")}` : valorDaTrilha(i.valorFixo, "moeda")) + (i.bloqueado ? " (bloqueado)" : "");

/** Os itens da tabela de preços: preço de cada um, o que entrou e o que saiu */
export function diferencaDeItensDaTabela(antes: unknown, depois: unknown): string[] {
  const mapa = (l: unknown) => new Map(((l ?? []) as ItemDeTabela[]).map((i) => [String(i.servicoId ?? i.produtoId), i]));
  const a = mapa(antes), d = mapa(depois);
  const nome = (i: ItemDeTabela) => i.servico?.nome ?? i.produto?.nome ?? "Item";
  const saida: string[] = [];
  for (const [id, i] of d) {
    const era = a.get(id);
    if (!era) saida.push(`${nome(i)}: incluído, ${precoDoItem(i)}`);
    else if (precoDoItem(era) !== precoDoItem(i)) saida.push(`${nome(i)}: ${precoDoItem(era)} → ${precoDoItem(i)}`);
  }
  for (const [id, i] of a) if (!d.has(id)) saida.push(`${nome(i)}: retirado, era ${precoDoItem(i)}`);
  return saida;
}
