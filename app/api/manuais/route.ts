import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroManual, enviarManual, listarManuais } from "@/lib/manuais/servidor";
import { MAX_BYTES_NO_BANCO, MSG } from "@/lib/manuais/regras";

/**
 * Frivo IA › manuais da empresa. GET: a lista (Equipamentos › Visualizar). POST (multipart): envia o PDF do manual ou o
 * CSV de códigos, com marca e modelo (Equipamentos › Editar); o PDF acima de 3 MB sobe por ./partes e termina em
 * ./concluir. Só desta empresa. O módulo Frivo IA é conferido pelo
 * middleware (rota do módulo).
 */
/** A leitura das páginas e a dos códigos levam mais que uma rota comum */
export const maxDuration = 300;

export async function GET() {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ manuais: await listarManuais(guard.session.user!.empresaId) });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  // o corpo que a hospedagem aceita num pedido só, mais a folga do formulário (acima disto a tela envia em partes)
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES_NO_BANCO + 64 * 1024) {
    return NextResponse.json({ erro: MSG.naoGravado }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof File)) return NextResponse.json({ erro: MSG.escolha }, { status: 400 });
  try {
    const r = await enviarManual(u.empresaId, u.id, {
      marca: String(form.get("marca") ?? ""),
      modelo: String(form.get("modelo") ?? ""),
      nome: String(form.get("nome") ?? ""),
      arquivo: { nome: arquivo.name, bytes: new Uint8Array(await arquivo.arrayBuffer()) },
    });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroManual) return NextResponse.json({ erro: e.message }, { status: e.status });
    console.error("[manuais] envio falhou:", e);
    return NextResponse.json({ erro: MSG.naoGravado }, { status: 500 });
  }
}
