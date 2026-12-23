/**
 * "Acessados recentemente" (o fim do Início, como no Field): o que a pessoa abriu por último. Regra pura.
 *
 * Fica guardado só o tipo, o id e a hora, na preferência da própria pessoa (chave "recentes", sem tabela nova). O nome
 * e a permissão são lidos na hora de mostrar: o registro renomeado aparece com o nome de agora, e o que a pessoa
 * deixou de poder ver some da lista.
 */
export const TIPOS_RECENTES = ["cliente", "ordem", "orcamento", "contrato", "equipamento", "projeto", "veiculo", "colaborador"] as const;
export type TipoRecente = (typeof TIPOS_RECENTES)[number];

export const ROTULO_RECENTE: Record<TipoRecente, string> = {
  cliente: "Cliente", ordem: "Ordem de serviço", orcamento: "Orçamento", contrato: "Contrato", equipamento: "Equipamento",
  projeto: "Obra", veiculo: "Veículo", colaborador: "Colaborador",
};

/** A primeira parte do endereço da ficha de cada tipo */
const PASTA: Record<string, TipoRecente> = {
  clientes: "cliente", ordens: "ordem", orcamentos: "orcamento", contratos: "contrato", equipamentos: "equipamento",
  projetos: "projeto", veiculos: "veiculo", colaboradores: "colaborador",
};

export const CHAVE_RECENTES = "recentes";
/** Quantos ficam guardados (a página "Ver todas") e quantos aparecem no Início */
export const MAX_RECENTES = 30;
export const RECENTES_NO_INICIO = 6;

export interface Acesso { tipo: TipoRecente; id: string; em: string }

const ID = /^[a-z0-9_-]{8,40}$/i;
/** Um registro no endereço é um cuid (ou hex): "novo", "cumprimento" e "viagens" são palavras da rota */
const ehId = (s: string) => /^c[a-z0-9]{20,}$/.test(s) || /^[0-9a-f-]{16,}$/i.test(s);

/** O registro aberto neste endereço ("/clientes/<id>", "/veiculos/<id>/editar"); null quando a tela não é uma ficha */
export function acessoDaRota(pathname: string): { tipo: TipoRecente; id: string } | null {
  const [pasta, id] = pathname.split("/").filter(Boolean);
  const tipo = PASTA[pasta ?? ""];
  return tipo && id && ehId(id) ? { tipo, id } : null;
}

/** Lê o que está gravado; qualquer coisa fora do formato é ignorada */
export function lerAcessos(valor: unknown): Acesso[] {
  const lista = valor && typeof valor === "object" ? (valor as { itens?: unknown }).itens : null;
  if (!Array.isArray(lista)) return [];
  return lista.filter((a): a is Acesso => !!a && typeof a === "object" && TIPOS_RECENTES.includes(a.tipo) && typeof a.id === "string" && ID.test(a.id)
    && typeof a.em === "string" && !Number.isNaN(Date.parse(a.em))).slice(0, MAX_RECENTES);
}

/** O registro aberto agora vai para o começo, sem repetir */
export function comNovoAcesso(atuais: readonly Acesso[], novo: { tipo: TipoRecente; id: string }, agora: Date): Acesso[] {
  return [{ ...novo, em: agora.toISOString() }, ...atuais.filter((a) => a.tipo !== novo.tipo || a.id !== novo.id)].slice(0, MAX_RECENTES);
}

/** "Agora", "Há 5 min", "Há 2 h", "Ontem", "Há 3 dias" */
export function haQuantoTempo(em: string, agora: Date = new Date()): string {
  const min = Math.floor((agora.getTime() - new Date(em).getTime()) / 60_000);
  if (min < 1) return "Agora";
  if (min < 60) return `Há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `Há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "Há 1 dia" : `Há ${dias} dias`;
}
