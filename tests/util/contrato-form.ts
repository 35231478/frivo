/**
 * O formulário do contrato (e da venda recorrente) nos testes de tela: uma página só, com blocos recolhidos (<details>) e
 * a repetição em dois campos (quantidade e unidade).
 */
import { act } from "react";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { repeticaoDoIntervalo } from "@/lib/orcamentos/recorrencia";

type Raiz = ParentNode;
/** O bloco recolhido pelo nome (data-bloco-recolhido): "atendimento", "reajuste", "opcoes-avancadas"… */
export const blocoDe = (raiz: Raiz, dado: string) => raiz.querySelector<HTMLDetailsElement>(`[data-bloco-recolhido="${dado}"]`)!;
/** De quantos em quantos meses a venda se repete, como está na tela */
export const passoNaTela = (raiz: Raiz) => Number(raiz.querySelector("[data-repetir-a-cada]")?.getAttribute("data-repetir-a-cada") ?? 0);

/** Digita o número e escolhe a unidade, como a pessoa faz */
export async function escolherIntervalo(raiz: Raiz, passo: number, como = repeticaoDoIntervalo(passo)) {
  const unidade = raiz.querySelector<HTMLSelectElement>("[data-repetir-a-cada]")!;
  await act(async () => { unidade.value = como.unidade; unidade.dispatchEvent(new Event("change", { bubbles: true })); });
  const numero = raiz.querySelector<HTMLInputElement>("[data-repetir-quantidade]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(numero, String(como.quantidade));
    numero.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { numero.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
}
export const escolherFrequencia = (raiz: Raiz, frequencia: string) => escolherIntervalo(raiz, passoCobranca(frequencia));
