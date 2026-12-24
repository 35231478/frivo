/**
 * RELATÓRIOS DO OPERACIONAL: o que quem entra pode abrir. Entrar pede Relatórios › Visualizar. A aba que mostra dado de
 * outro módulo pede também a permissão dele, com o módulo ligado: Orçamentos (em reais), Veículos, Despesas (em reais, a
 * permissão da tela Despesas de campo) e, na Climatização, o PMOC. Vale para a aba, a lista, o endereço digitado e o
 * Exportar.
 */
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { ABAS, ehListaDespesa, ehListaOrcamento, ehListaVeiculo, type AbaRelatorio, type RecorteLista } from "./abas";
import type { UsuarioRelatorio } from "./contexto";

export interface AcessoRelatorio {
  abas: AbaRelatorio[];
  /** O bloco do PMOC, na aba Climatização */
  pmoc: boolean;
}

export async function acessoAosRelatorios(u: UsuarioRelatorio): Promise<AcessoRelatorio> {
  const ve = async (modulo: "orcamentos" | "veiculos" | "financeiro" | "pmoc") => pode(u.permissoes, modulo, "visualizar", u.role ?? undefined) && temModulo(u.empresaId, modulo);
  const [orcamentos, veiculos, despesas, pmoc] = await Promise.all([ve("orcamentos"), ve("veiculos"), ve("financeiro"), ve("pmoc")]);
  const pedem: Partial<Record<AbaRelatorio, boolean>> = { orcamentos, veiculos, despesas };
  return { abas: ABAS.map((a) => a.id).filter((a) => pedem[a] ?? true), pmoc };
}

/** A lista vale pelo que ela mostra, não pela aba do endereço: `aba=atividades&lista=orc-aprovados` também pede a permissão */
export function podeAbrir(acesso: AcessoRelatorio, aba: AbaRelatorio, r: RecorteLista | null): boolean {
  if (!acesso.abas.includes(aba)) return false;
  if (!r) return true;
  if (r.lista === "pmoc") return acesso.pmoc;
  // O custo do veículo é do Financeiro também
  if (r.lista === "vei-custos") return acesso.abas.includes("veiculos") && acesso.abas.includes("despesas");
  const daLista = ehListaOrcamento(r.lista) ? "orcamentos" : ehListaVeiculo(r.lista) ? "veiculos" : ehListaDespesa(r.lista) ? "despesas" : null;
  return !daLista || acesso.abas.includes(daLista);
}
