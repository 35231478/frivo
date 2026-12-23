/**
 * O formulário do contrato (e da venda recorrente) nos testes de tela: uma página só, com blocos recolhidos (<details>) e
 * a repetição em dois campos (quantidade e unidade).
 */
import { act } from "react";
import { repeticaoDaFrequencia } from "@/lib/orcamentos/recorrencia";

type Raiz = ParentNode;
/** O bloco recolhido pelo nome (data-bloco-recolhido): "atendimento", "reajuste", "opcoes-avancadas"… */
export const blocoDe = (raiz: Raiz, dado: string) => raiz.querySelector<HTMLDetailsElement>(`[data-bloco-recolhido="${dado}"]`)!;
/** A frequência escolhida (MENSAL…ANUAL) */
export const frequenciaNaTela = (raiz: Raiz) => raiz.querySelector("[data-repetir-a-cada]")?.getAttribute("data-repetir-a-cada") ?? null;
/** "1 mês", "3 meses", "1 ano": as opções de quantidade da unidade escolhida */
export const quantidadesNaTela = (raiz: Raiz) => [...raiz.querySelector<HTMLSelectElement>("[data-repetir-quantidade]")!.options].map((o) => o.value);

async function mudar(sel: HTMLSelectElement, v: string) {
  await act(async () => { sel.value = v; sel.dispatchEvent(new Event("change", { bubbles: true })); });
}
/** Escolhe a frequência como a pessoa faz: a unidade e depois a quantidade */
export async function escolherFrequencia(raiz: Raiz, frequencia: string) {
  const { quantidade, unidade } = repeticaoDaFrequencia(frequencia);
  await mudar(raiz.querySelector<HTMLSelectElement>("[data-repetir-a-cada]")!, unidade);
  await mudar(raiz.querySelector<HTMLSelectElement>("[data-repetir-quantidade]")!, String(quantidade));
}
