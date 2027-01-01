import { normalizarFala } from "@/lib/ia/entender";

/** A opção respondida: o número da lista, ou palavras que só uma delas tem. null = não escolheu (ou serve a mais de uma) */
export function escolhaTexto(texto: string, opcoes: readonly string[]): string | null {
  const n = normalizarFala(texto), numero = /^(?:(?:a|o|opcao|numero) )?(\d{1,2})[.)]?$/.exec(n);
  if (numero) return opcoes[Number(numero[1]) - 1] ?? null;
  const ditas = n.replace(/^[ao] /, "").split(" ").filter((p) => p && !/^(da|de|do|na|no|em|os|as|um|uma)$/.test(p));
  if (!ditas.length) return null;
  const servem = opcoes.filter((o) => { const palavras = new Set(normalizarFala(o).split(/[^a-z0-9]+/)); return ditas.every((p) => palavras.has(p)); });
  return servem.length === 1 ? servem[0] : null;
}
