import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import type { EntidadeCadastro } from "@/lib/cadastros/registro";

// Fora de cadastro-padrao: o editor de conta financeira, que está em todo campo de cadastro, só precisa de salvar. Vindo
// de lá, trazia a tela de cadastros inteira, com a importação de planilha, para o JavaScript de cada tela com o campo

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ItemCadastroTela = Record<string, any> & { id: string; nome: string; ativo: boolean };

/** O que a tela abriu dos campos que ela grava: o servidor confere se outra pessoa mudou (lib/cadastros/ao-mesmo-tempo) */
export const comoAbriu = (item: ItemCadastroTela, corpo: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(corpo).filter((k) => k in item).map((k) => [k, item[k] ?? null]));

/** Grava pela rota genérica (POST cria / PATCH edita) — usado pelos editores próprios. */
export async function salvarCadastro(entidade: EntidadeCadastro, id: string | null, corpo: Record<string, unknown>, aberto?: ItemCadastroTela | null):
  Promise<{ ok: true; item: ItemCadastroTela } | { ok: false; erro: string; campos?: Record<string, string> }> {
  try {
    const res = id
      ? await gravarConferindoMudanca(`/api/cadastros/${entidade}/${id}`, { ...corpo, ...(aberto && { antes: comoAbriu(aberto, corpo) }) }, "PATCH")
      : await fetch(`/api/cadastros/${entidade}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await res.json().catch(() => null);
    // `campos` (ERRO NO CAMPO): o editor próprio marca o campo certo (e-mail de login em uso, nome repetido…)
    if (!res.ok || !d?.id) return { ok: false, erro: d?.erro ?? "Não foi possível salvar. Tente de novo.", ...(d?.campos ? { campos: d.campos } : {}) };
    return { ok: true, item: d };
  } catch { return { ok: false, erro: "Sem conexão: nada foi salvo. Tente de novo." }; }
}
