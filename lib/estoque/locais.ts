/**
 * LOCAIS DE ESTOQUE (padrão Conta Azul): regras puras. O saldo do produto é um só (o da empresa); o de cada local é conta:
 *
 *   outro local = entradas e saídas com esse local + transferências que entraram − as que saíram
 *   principal   = saldo da empresa − os outros locais − os veículos
 *
 * O principal nasce com a empresa (Almoxarifado) e guarda tudo o que não tem local escrito, inclusive o que foi lançado
 * antes de existirem locais. O padrão é o que a movimentação nova traz escolhido e onde a compra, a venda e a OS entram e
 * saem; dá para trocar. Os veículos são locais também, com o saldo deles (lib/estoque/veiculo).
 */
import { formatarQtd } from "@/lib/estoque/regras";

export const NOME_LOCAL_PRINCIPAL = "Almoxarifado";

export interface LocalDaEmpresa {
  id: string;
  nome: string;
  tipo: "LOCAL" | "VEICULO";
  padrao: boolean;
  principal: boolean;
  ativo: boolean;
}

/**
 * O saldo de um produto num local; `null` = o veículo nunca foi contado, o saldo não é conhecido. `registrado`: o que se
 * sabe dele mesmo assim (o que entrou menos o que saiu), e que já saiu da conta do principal.
 */
export interface SaldoNoLocal { localId: string; quantidade: number | null; registrado?: number }

/** O número para mostrar e somar: o saldo, ou o registrado no veículo sem contagem (a soma dos locais fecha com o disponível) */
export const quantidadeRegistrada = (s: Pick<SaldoNoLocal, "quantidade" | "registrado">) => s.quantidade ?? s.registrado ?? 0;

/** "3 un", "3 un, sem contagem" (só o registrado) ou "sem contagem" */
export function textoSaldoNoLocal(s: Pick<SaldoNoLocal, "quantidade" | "registrado">, unidade: string): string {
  const q = `${formatarQtd(quantidadeRegistrada(s))} ${unidade}`;
  return s.quantidade != null ? q : s.registrado ? `${q}, sem contagem` : "sem contagem";
}

/** O local que entra escolhido: o padrão ativo, ou o principal */
export const localPadrao = (locais: readonly LocalDaEmpresa[]) =>
  locais.find((l) => l.padrao && l.ativo) ?? locais.find((l) => l.principal) ?? null;

/** Com um local só não há o que escolher: as telas não mostram o campo Local */
export const temMaisDeUmLocal = (locais: readonly LocalDaEmpresa[]) => locais.filter((l) => l.ativo).length > 1;
