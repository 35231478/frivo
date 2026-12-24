/**
 * OS igual ao Field: a aba MOVIMENTAÇÕES. O Field lista o que saiu do estoque para a OS, com o filtro "Depósito" ou
 * "Inventário", a busca e, sem nada, o vazio com o 0. No Frivo (regra pura, sem banco):
 *
 *  - Depósito: o razão do estoque da empresa com esta OS (movimentacoes_estoque, origem OS, ref_id = a OS): o que foi
 *    separado, usado em campo, devolvido e os estornos de cada um;
 *  - Inventário: o que foi carregado no veículo para esta OS ("O que levar", estoque_transferencias). Não mexe no saldo
 *    da empresa: o material só muda de lugar, para o estoque do veículo.
 *
 * O servidor monta as linhas (lib/os/movimentacoes-server); a tela filtra e busca aqui.
 */
import type { CodigoVisto } from "@/lib/produtos/codigo";
import type { TipoMov } from "@/lib/estoque/regras";

export const FILTROS_MOVIMENTACAO = ["deposito", "inventario"] as const;
export type FiltroMovimentacao = (typeof FILTROS_MOVIMENTACAO)[number];
export const ROTULO_FILTRO_MOVIMENTACAO: Record<FiltroMovimentacao, string> = { deposito: "Depósito", inventario: "Inventário" };

export interface LinhaMovimentacao {
  id: string;
  /** de onde: o estoque da empresa (depósito) ou o veículo (inventário) */
  onde: FiltroMovimentacao;
  /** ISO */
  data: string;
  produto: string;
  codigo: CodigoVisto;
  unidade: string;
  /** com sinal: + volta ao estoque (ou entra no veículo), − sai do estoque */
  quantidade: number;
  /** o que aconteceu, em palavras ("Separado para a OS", "Usado na OS"…) */
  acao: string;
  /** o depósito (Estoque da empresa) ou o veículo (placa e modelo) */
  local: string;
  usuario: string | null;
  observacao: string | null;
}

/**
 * O que a linha do razão quer dizer para a OS: a separação, o uso e a devolução, e o estorno de cada um (sinal +/−).
 * No uso do material separado, o razão tem duas linhas: a reserva que se encerra e a saída. A primeira não é separação
 * desfeita: quem diz qual é o caso é a observação gravada com o lançamento ("Separação desfeita — …" ou "Consumo — …").
 */
export function acaoDoMovimento(tipo: TipoMov, quantidade: number, observacao?: string | null): string {
  const entra = quantidade > 0;
  const daSeparacao = !observacao || observacao.startsWith("Separação");
  switch (tipo) {
    case "RESERVA": return entra ? (daSeparacao ? "Separação desfeita" : "Baixa da separação") : daSeparacao ? "Separado para a OS" : "Volta à separação";
    case "SAIDA": return entra ? "Uso desfeito" : "Usado na OS";
    case "DEVOLUCAO": return entra ? "Devolvido ao estoque" : "Devolução desfeita";
    case "ENTRADA": return "Entrada no estoque";
    case "AJUSTE": return "Ajuste do estoque";
  }
}

/** Como o veículo aparece na linha: placa e modelo (sem cadastro: "Veículo") */
export const rotuloDoVeiculo = (v: { placa?: string | null; modelo?: string | null } | null | undefined) =>
  v ? [v.placa, v.modelo].filter(Boolean).join(" · ") || "Veículo" : "Veículo";

/** Sem acento e em minúsculas: a busca acha "valvula" em "Válvula" */
const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** As linhas do filtro escolhido que batem com a busca (produto, código, o que aconteceu, local, quem ou observação) */
export function filtrarMovimentacoes(linhas: readonly LinhaMovimentacao[], filtro: FiltroMovimentacao, busca: string): LinhaMovimentacao[] {
  const termo = normal(busca.trim());
  return linhas.filter((l) => l.onde === filtro && (!termo || normal(
    [l.produto, l.codigo != null ? String(l.codigo) : "", l.acao, l.local, l.usuario ?? "", l.observacao ?? ""].join(" "),
  ).includes(termo)));
}

/** Quantas há em cada filtro (o número ao lado de Depósito e de Inventário no seletor) */
export function contarPorFiltro(linhas: readonly LinhaMovimentacao[]): Record<FiltroMovimentacao, number> {
  return { deposito: linhas.filter((l) => l.onde === "deposito").length, inventario: linhas.filter((l) => l.onde === "inventario").length };
}

/** O filtro que abre: Depósito, como no Field; sem nada no depósito e com algo no veículo, Inventário */
export function filtroInicial(linhas: readonly LinhaMovimentacao[]): FiltroMovimentacao {
  const n = contarPorFiltro(linhas);
  return n.deposito === 0 && n.inventario > 0 ? "inventario" : "deposito";
}
