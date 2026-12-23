/**
 * Os filtros em chips da lista de Orçamentos (Field, op04): Situações, Moeda, Cliente, Etiquetas do cliente, Marcadores
 * do orçamento, Contratante e Criado por. Cada chip escolhe um ou mais valores, que vão para a URL separados por vírgula (`?situacoes=APROVADO,VISUALIZADO`), e o
 * servidor monta o `where` com a mesma regra. Regra pura: a lista, a planilha e os testes usam a mesma.
 */
import { ETAPAS_CICLO, LABELS_ETAPA, whereEtapa, type EtapaCiclo } from "@/lib/orcamentos/ciclo";

/** O Frivo trabalha só em real: o chip Moeda existe (igual ao Field) e tem uma opção */
export const MOEDAS = [{ value: "BRL", label: "Real (R$)" }] as const;
export const MOEDA_PADRAO = "BRL";

export const PARAMS_CHIPS = ["situacoes", "moeda", "clienteId", "etiquetaCliente", "marcadorId", "contratanteId", "criadoPorId"] as const;
export type ParamChip = (typeof PARAMS_CHIPS)[number];

/** "a,b,,c" → ["a","b","c"] (sem repetidos e sem vazios) */
export function lerLista(v: string | null | undefined): string[] {
  if (!v) return [];
  return [...new Set(v.split(",").map((s) => s.trim()).filter(Boolean))];
}

export function escreverLista(valores: string[]): string | null {
  const l = [...new Set(valores.filter(Boolean))];
  return l.length ? l.join(",") : null;
}

/** A etiqueta do cliente é texto livre e pode ter vírgula, que separa os valores na URL */
export const valorDaEtiqueta = (e: string) => e.replace(/%/g, "%25").replace(/,/g, "%2C");
const etiquetaDoValor = (v: string) => v.replace(/%2C/g, ",").replace(/%25/g, "%");

/** As situações do chip, na ordem do ciclo */
export const OPCOES_SITUACOES = ETAPAS_CICLO.map((e) => ({ value: e, label: LABELS_ETAPA[e] }));

/**
 * As condições dos chips (uma por chip ligado, para entrar num AND). `hoje` = início do dia civil de hoje.
 * Situações: OU entre as etapas escolhidas. Escolher "Cancelado" traz os cancelados (fora da lista padrão).
 * Moeda: tudo é real; outra moeda não acha nada.
 */
export function condicoesChips(sp: Partial<Record<ParamChip, string | undefined>>, hoje: Date): object[] {
  const c: object[] = [];
  const etapas = lerLista(sp.situacoes).filter((e): e is EtapaCiclo => (ETAPAS_CICLO as string[]).includes(e));
  if (etapas.length) c.push({ OR: etapas.map((e) => whereEtapa(e, hoje)!) });
  const moedas = lerLista(sp.moeda);
  if (moedas.length && !moedas.includes(MOEDA_PADRAO)) c.push({ id: { in: [] } });
  const clientes = lerLista(sp.clienteId);
  if (clientes.length) c.push({ clienteId: { in: clientes } });
  // As etiquetas do cadastro do cliente: com qualquer uma das escolhidas
  const etiquetas = lerLista(sp.etiquetaCliente).map(etiquetaDoValor);
  if (etiquetas.length) c.push({ cliente: { etiquetas: { hasSome: etiquetas } } });
  // Parte 18e: Marcadores (as "Etiquetas" do Field; com qualquer um dos escolhidos) e Contratante
  const marcadores = lerLista(sp.marcadorId);
  if (marcadores.length) c.push({ marcadores: { some: { marcadorId: { in: marcadores } } } });
  const contratantes = lerLista(sp.contratanteId);
  if (contratantes.length) c.push({ contratanteId: { in: contratantes } });
  const autores = lerLista(sp.criadoPorId);
  if (autores.length) c.push({ criadoPorId: { in: autores } });
  return c;
}

/** As situações escolhidas incluem Cancelado? (então a lista não esconde os cancelados) */
export function pedeCancelados(situacoes: string | null | undefined): boolean {
  return lerLista(situacoes).includes("CANCELADO");
}
