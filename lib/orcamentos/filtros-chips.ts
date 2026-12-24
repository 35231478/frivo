/**
 * Os filtros em chips da lista de Orçamentos (Field, op04): Situações, Moeda, Cliente, Marcadores, Marcadores do
 * cliente, Contratante, Criado por e Vendedor. Cada chip escolhe um ou mais valores, que vão para a URL separados por vírgula (`?situacoes=APROVADO,VISUALIZADO`), e o
 * servidor monta o `where` com a mesma regra. Regra pura: a lista, a planilha e os testes usam a mesma.
 */
import { ETAPAS_CICLO, LABELS_ETAPA, whereEtapa, type EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { ROTULO_DESCONTO, situacaoDoDesconto, type SituacaoDesconto } from "@/lib/orcamentos/aprovacao-desconto";

/** O Frivo trabalha só em real: o chip Moeda existe (igual ao Field) e tem uma opção */
export const MOEDAS = [{ value: "BRL", label: "Real (R$)" }] as const;
export const MOEDA_PADRAO = "BRL";

export const PARAMS_CHIPS = ["situacoes", "moeda", "clienteId", "marcadorId", "marcadorClienteId", "contratanteId", "criadoPorId", "vendedorId", "catalogo", "desconto"] as const;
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

/** O filtro Produto/Serviço guarda os dois cadastros num parâmetro só: "s-<id do serviço>" e "p-<id do produto>" */
export const chaveCatalogo = (tipo: "SERVICO" | "PRODUTO", id: string) => `${tipo === "SERVICO" ? "s" : "p"}-${id}`;
export function lerCatalogo(v: string | null | undefined): { servicos: string[]; produtos: string[] } {
  const l = lerLista(v), dos = (letra: string) => l.filter((x) => x.startsWith(`${letra}-`)).map((x) => x.slice(2)).filter(Boolean);
  return { servicos: dos("s"), produtos: dos("p") };
}

/** O desconto que passou do limite do perfil (lib/orcamentos/aprovacao-desconto) */
export const OPCOES_DESCONTO = (Object.keys(ROTULO_DESCONTO) as SituacaoDesconto[]).map((s) => ({ value: s, label: ROTULO_DESCONTO[s] }));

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
  // Parte 18e: Marcadores (as "Etiquetas" do Field; com qualquer um dos escolhidos) e Contratante
  const marcadores = lerLista(sp.marcadorId);
  if (marcadores.length) c.push({ marcadores: { some: { marcadorId: { in: marcadores } } } });
  const doCliente = lerLista(sp.marcadorClienteId);
  if (doCliente.length) c.push({ cliente: { marcadores: { some: { marcadorId: { in: doCliente } } } } });
  const contratantes = lerLista(sp.contratanteId);
  if (contratantes.length) c.push({ contratanteId: { in: contratantes } });
  const autores = lerLista(sp.criadoPorId);
  if (autores.length) c.push({ criadoPorId: { in: autores } });
  const vendedores = lerLista(sp.vendedorId);
  if (vendedores.length) c.push({ vendedorId: { in: vendedores } });
  const descontos = lerLista(sp.desconto).filter((d) => situacaoDoDesconto(d));
  if (descontos.length) c.push({ descontoAprovacao: { in: descontos } });
  // Produto/Serviço (como no Conta Azul): com qualquer um dos itens escolhidos
  const { servicos, produtos } = lerCatalogo(sp.catalogo);
  if (servicos.length || produtos.length) c.push({ OR: [
    ...(servicos.length ? [{ servicos: { some: { servicoId: { in: servicos } } } }] : []),
    ...(produtos.length ? [{ produtos: { some: { produtoId: { in: produtos } } } }] : []),
  ] });
  return c;
}

/** As situações escolhidas incluem Cancelado? (então a lista não esconde os cancelados) */
export function pedeCancelados(situacoes: string | null | undefined): boolean {
  return lerLista(situacoes).includes("CANCELADO");
}
