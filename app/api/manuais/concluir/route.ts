import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroManual, concluirEnvio } from "@/lib/manuais/servidor";
import { MSG } from "@/lib/manuais/regras";

/**
 * POST /api/manuais/concluir { envio, partes, nomeArquivo, marca, modelo } (Equipamentos › Editar): com todas as partes
 * no armazenamento, monta o PDF, lê e grava. Falta parte: 409 com `recomecar`. Repetir depois de pronto não duplica.
 */
export const maxDuration = 300;

const texto = (v: unknown) => (typeof v === "string" ? v : "");

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const c = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!c || typeof c !== "object") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const r = await concluirEnvio(u.empresaId, u.id, {
      envio: texto(c.envio), partes: Number(c.partes), nomeArquivo: texto(c.nomeArquivo) || "manual.pdf", marca: texto(c.marca), modelo: texto(c.modelo), nome: texto(c.nome),
    });
    if (!r) return NextResponse.json({ erro: MSG.incompleto, recomecar: true }, { status: 409 });
    return NextResponse.json(r, { status: r.repetido ? 200 : 201 });
  } catch (e) {
    if (e instanceof ErroManual) return NextResponse.json({ erro: e.message }, { status: e.status });
    console.error("[manuais] conclusão falhou:", e);
    return NextResponse.json({ erro: MSG.naoGravado }, { status: 500 });
  }
}
