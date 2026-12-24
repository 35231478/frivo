import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { dispensaSchema } from "@/lib/ocorrencias/regras";
import { exigirOcorrencias, respostaDoErro } from "@/lib/ocorrencias/api-server";
import { dispensar } from "@/lib/ocorrencias/servidor";
import { agendarCorretivas, MAX_OCORRENCIAS_LOTE } from "@/lib/ocorrencias/lote-server";

const ids = z.array(z.string().trim().min(1)).min(1, "Escolha pelo menos uma pendência.").max(MAX_OCORRENCIAS_LOTE, `No máximo ${MAX_OCORRENCIAS_LOTE} de uma vez.`);
const loteSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("dispensar"), ids, motivo: dispensaSchema }),
  /** Quem executa, como toda OS nova (lib/os/abertura) */
  z.object({ acao: z.literal("corretiva"), ids, execucao: z.unknown() }),
]);

/**
 * A34 — POST: as ações em lote do painel. `dispensar` (com o motivo) e `corretiva` (uma OS por local; exige também
 * "OS › Criar"). O orçamento em lote abre o construtor de orçamento (/orcamentos/novo?ocorrencias=...), por local.
 * Só as ocorrências dos tipos que a pessoa trata.
 */
export async function POST(req: NextRequest) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const parsed = loteSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const a = parsed.data;
  try {
    if (a.acao === "dispensar") return NextResponse.json({ dispensadas: await dispensar(g.ator, a.ids, a.motivo) });
    const user = (await auth())?.user;
    if (!pode(user?.permissoes as Permissoes, "ordens", "criar", user?.role)) return NextResponse.json({ erro: "Sem permissão para criar OS. Fale com o administrador." }, { status: 403 });
    return NextResponse.json({ ordens: await agendarCorretivas(g.ator, a.ids, a.execucao) }, { status: 201 });
  } catch (e) {
    return respostaDoErro(e);
  }
}
