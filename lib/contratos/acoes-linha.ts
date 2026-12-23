/**
 * Frente F, item 4: as ações da LINHA do contrato na lista (como no CA: Renovar, Editar, Atualizar e Encerrar). A lista não
 * repete os diálogos da ficha: cada ação abre a ficha do contrato com o diálogo certo já aberto (`?acao=`), onde estão o
 * reajuste junto da renovação e o impacto do encerramento (OS agendadas e previsões que caem).
 *
 * Quem não tem Contratos › Editar não vê ações (a ficha e as rotas conferem de novo). Regra pura: a lista e os testes.
 */
import { podeRenovar } from "@/lib/contratos/renovacao";

export type IdAcaoContrato = "renovar" | "editar" | "atualizar" | "encerrar";
export interface AcaoLinhaContrato { id: IdAcaoContrato; rotulo: string; href: string }

/** As ações que a ficha abre sozinha ao carregar (`/contratos/[id]?acao=…`) */
export const ACOES_DA_FICHA = ["renovar", "editar", "atualizar", "encerrar"] as const;
export type AcaoDaFicha = (typeof ACOES_DA_FICHA)[number];

/** O `?acao=` da ficha, só os valores conhecidos (o resto é ignorado) */
export const acaoDaFicha = (v: string | null | undefined): AcaoDaFicha | null =>
  (ACOES_DA_FICHA as readonly string[]).includes(v ?? "") ? (v as AcaoDaFicha) : null;

/** O endereço da ficha com o diálogo da ação já aberto */
export const hrefAcaoDaFicha = (contratoId: string, acao: AcaoDaFicha) => `/contratos/${contratoId}?acao=${acao}`;

/** Encerrado e cancelado já saíram: não há o que encerrar */
const ENCERRAVEL = (status: string) => status !== "ENCERRADO" && status !== "CANCELADO";

export function acoesDaLinhaContrato(
  ct: { id: string; status: string; dataFim: string | null },
  o: { podeEditar: boolean },
): AcaoLinhaContrato[] {
  if (!o.podeEditar) return [];
  const acoes: AcaoLinhaContrato[] = [];
  if (podeRenovar(ct)) acoes.push({ id: "renovar", rotulo: "Renovar", href: hrefAcaoDaFicha(ct.id, "renovar") });
  // Editar pergunta antes: só a próxima cobrança ou todas as próximas (components/contratos/editar-contrato)
  acoes.push({ id: "editar", rotulo: "Editar", href: hrefAcaoDaFicha(ct.id, "editar") });
  if (!ENCERRAVEL(ct.status)) return acoes;
  acoes.push({ id: "atualizar", rotulo: "Atualizar", href: hrefAcaoDaFicha(ct.id, "atualizar") });
  acoes.push({ id: "encerrar", rotulo: "Encerrar", href: hrefAcaoDaFicha(ct.id, "encerrar") });
  return acoes;
}

/** Tira o `?acao=` da barra de endereço depois de abrir o diálogo (recarregar a página não abre de novo) */
export function limparAcaoDaUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("acao")) return;
  url.searchParams.delete("acao");
  window.history.replaceState(window.history.state, "", url.pathname + (url.search ? url.search : "") + url.hash);
}
