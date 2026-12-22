import { NextRequest, NextResponse } from "next/server";
import { exigirAdminExportacao } from "@/lib/exportacao/acesso";
import { abrirDownload, ErroExportacao } from "@/lib/exportacao/segundo-plano";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * O link da exportação pronta: GET /api/configuracoes/exportar-dados/<id>/arquivo. Só o administrador da empresa dona
 * da exportação, só enquanto vale (VALIDADE_DIAS). Cada download é registrado antes do primeiro byte (quem, quando, IP
 * e navegador). Só lê: gerar é o POST da lista.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAdminExportacao();
  if (!g.ok) return g.resposta;
  const { id } = await params;
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
    const d = await abrirDownload({ id, empresaId: g.empresaId, usuario: g.usuario, ip: ip ?? null, navegador: req.headers.get("user-agent") });
    return new Response(d.corpo, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(d.tamanho),
        "Content-Disposition": `attachment; filename="${d.nome}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof ErroExportacao) return NextResponse.json({ erro: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
    throw e;
  }
}
