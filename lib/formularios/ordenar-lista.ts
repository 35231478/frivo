/** A ordem da lista de Formulários pelo cabeçalho das colunas. Puro: a tela e o teste. */
import type { Ordem } from "@/lib/listagem";

export interface FormularioNaLista { nome: string; visibilidade?: string | null; campos: readonly unknown[]; criadoEm?: string | null; atualizadoEm?: string | null }

const texto = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
const data = (v?: string | null) => (v ? new Date(v).getTime() : 0);

const COMPARAR: Record<string, (a: FormularioNaLista, b: FormularioNaLista) => number> = {
  nome: (a, b) => texto(a.nome, b.nome),
  visibilidade: (a, b) => texto(a.visibilidade ?? "PUBLICO", b.visibilidade ?? "PUBLICO"),
  campos: (a, b) => a.campos.length - b.campos.length,
  criadoEm: (a, b) => data(a.criadoEm) - data(b.criadoEm),
  atualizadoEm: (a, b) => data(a.atualizadoEm) - data(b.atualizadoEm),
};

/** Sem coluna escolhida, a lista fica como veio (por nome); no empate, vale o nome, sempre de A a Z */
export function ordenarFormularios<T extends FormularioNaLista>(lista: readonly T[], ordem: Ordem): T[] {
  const comparar = ordem.campo ? COMPARAR[ordem.campo] : undefined;
  if (!comparar) return [...lista];
  const sinal = ordem.dir === "desc" ? -1 : 1;
  return [...lista].sort((a, b) => sinal * comparar(a, b) || texto(a.nome, b.nome));
}
