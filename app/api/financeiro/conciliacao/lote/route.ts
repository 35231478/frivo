import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { poderesDeLancar } from "@/lib/financeiro/conciliacao-permissao";
import { conciliarLote, type LinhaDoLote } from "@/lib/financeiro/conciliacao-server";
import { recusaVirarFolha } from "@/lib/financeiro/sigilo-folha-server";
import { permiteDoUsuario } from "@/lib/clientes/escolha-server";
import { MSG_FOLHA } from "@/lib/financeiro/sigilo-folha";

const id = z.string().max(40);
const itemId = id.min(1);
const linha = z.union([
  z.object({ itemId, chave: z.string().min(3).max(80) }),
  z.object({ itemId, novo: z.object({ descricao: z.string().max(300), categoriaId: id, contraparteId: z.string().max(60).nullish(), centroCustoId: id.nullish() }) }),
  z.object({ itemId, transferencia: z.object({ outraContaId: id, descricao: z.string().max(300).nullish() }) }),
]);
const schema = z.object({ pares: z.array(linha).min(1).max(200) });

/**
 * POST — Conciliar em lote as linhas selecionadas (docs/fluxo-extrato/proposta.md, Parte 7): o par encontrado (`chave`),
 * o Novo lançamento já preenchido (`novo`) ou a Nova transferência (`transferencia`). Cada linha na sua transação; devolve os feitos e os que não deram, com o motivo. Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha os lançamentos do banco." }, { status: 400 });
  const u = g.session.user!;
  // Folha: a mesma recusa do Novo lançamento de uma linha só, sem segurar as outras linhas
  const recusa = async (l: LinhaDoLote) => ("novo" in l && (await recusaVirarFolha(u, { categoriaId: l.novo.categoriaId })) ? MSG_FOLHA : null);
  return NextResponse.json(await conciliarLote({ empresaId: u.empresaId, usuarioId: u.id ?? null, pares: parsed.data.pares, recusa, ...poderesDeLancar(u), marcarTipo: { usuarioNome: u.name || "Usuário", permite: permiteDoUsuario(u) } }));
}
