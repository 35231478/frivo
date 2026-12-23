import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroManual, enviarManual, listarManuais } from "@/lib/manuais/servidor";
import { MAX_BYTES_PDF } from "@/lib/manuais/regras";

/**
 * Frivo IA › manuais da empresa. GET: a lista (Equipamentos › Visualizar). POST (multipart): envia o PDF do manual ou o
 * CSV de códigos, com marca e modelo (Equipamentos › Editar). Só desta empresa. O módulo Frivo IA é conferido pelo
 * middleware (rota do módulo).
 */
export async function GET() {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ manuais: await listarManuais(guard.session.user!.empresaId) });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  // recusa antes de ler o corpo inteiro: o limite do PDF mais a folga do formulário
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES_PDF + 64 * 1024) {
    return NextResponse.json({ erro: "Manual acima de 4 MB. Envie só o capítulo de códigos de erro ou a tabela em CSV." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof File)) return NextResponse.json({ erro: "Escolha o arquivo do manual." }, { status: 400 });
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
    return NextResponse.json({ erro: "Manual não gravado. Tente de novo." }, { status: 500 });
  }
}
