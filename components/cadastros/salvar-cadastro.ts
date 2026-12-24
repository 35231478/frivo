import type { EntidadeCadastro } from "@/lib/cadastros/registro";

// Fora de cadastro-padrao: o editor de conta financeira, que está em todo campo de cadastro, só precisa de salvar. Vindo
// de lá, trazia a tela de cadastros inteira, com a importação de planilha, para o JavaScript de cada tela com o campo

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ItemCadastroTela = Record<string, any> & { id: string; nome: string; ativo: boolean };

/** Grava pela rota genérica (POST cria / PATCH edita) — usado pelos editores próprios. */
export async function salvarCadastro(entidade: EntidadeCadastro, id: string | null, corpo: Record<string, unknown>):
  Promise<{ ok: true; item: ItemCadastroTela } | { ok: false; erro: string; campos?: Record<string, string> }> {
  try {
    const res = await fetch(id ? `/api/cadastros/${entidade}/${id}` : `/api/cadastros/${entidade}`, {
      method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    });
    const d = await res.json().catch(() => null);
    // `campos` (ERRO NO CAMPO): o editor próprio marca o campo certo (e-mail de login em uso, nome repetido…)
    if (!res.ok || !d?.id) return { ok: false, erro: d?.erro ?? "Não foi possível salvar. Tente de novo.", ...(d?.campos ? { campos: d.campos } : {}) };
    return { ok: true, item: d };
  } catch { return { ok: false, erro: "Sem conexão: nada foi salvo. Tente de novo." }; }
}
