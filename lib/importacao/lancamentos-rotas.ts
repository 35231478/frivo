import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { Permissoes } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { temModulo } from "@/lib/modulos/servidor";
import { podeLancar, type QuemImporta } from "@/lib/importacao/lancamentos-server";

/** Quem importa receitas e despesas: quem lança um dos dois lados. A linha do lado que não pode vira erro. A empresa é a da sessão */
export async function exigirImportarLancamentos(): Promise<{ ok: true; quem: QuemImporta } | { ok: false; resposta: NextResponse }> {
  const session = await auth();
  const u = session?.user;
  if (!u) return { ok: false, resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return { ok: false, resposta: doApp };
  const quem: QuemImporta = { id: u.id, nome: u.name ?? "", empresaId: u.empresaId, role: u.role ?? undefined, permissoes: (u.permissoes ?? {}) as Permissoes };
  if (!podeLancar(quem, "RECEITA") && !podeLancar(quem, "DESPESA"))
    return { ok: false, resposta: NextResponse.json({ erro: "Sem permissão para lançar receitas e despesas. Fale com o administrador." }, { status: 403 }) };
  if (!(await temModulo(quem.empresaId, "financeiro")))
    return { ok: false, resposta: NextResponse.json({ erro: MSG_MODULO_DESLIGADO("financeiro"), modulo: "financeiro" }, { status: 403 }) };
  return { ok: true, quem };
}
