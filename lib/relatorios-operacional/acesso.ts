/**
 * RELATÓRIOS DO OPERACIONAL: as abas de quem entra. Entrar pede Relatórios › Visualizar; a aba Orçamentos, que é valor em
 * reais, pede também Orçamentos › Visualizar e o módulo de orçamentos ligado. Vale para a aba, a lista, o endereço
 * digitado e o Exportar.
 */
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { ABAS, ehListaOrcamento, type AbaRelatorio, type RecorteLista } from "./abas";
import type { UsuarioRelatorio } from "./contexto";

export async function abasDeQuemVe(u: UsuarioRelatorio): Promise<AbaRelatorio[]> {
  const orcamentos = pode(u.permissoes, "orcamentos", "visualizar", u.role ?? undefined) && (await temModulo(u.empresaId, "orcamentos"));
  return ABAS.map((a) => a.id).filter((a) => a !== "orcamentos" || orcamentos);
}

/** A lista vale pelo que ela mostra, não pela aba do endereço: `aba=atividades&lista=orc-aprovados` também pede a permissão */
export const podeAbrir = (abas: readonly AbaRelatorio[], aba: AbaRelatorio, lista: RecorteLista | null): boolean =>
  abas.includes(aba) && (!lista || !ehListaOrcamento(lista.lista) || abas.includes("orcamentos"));
