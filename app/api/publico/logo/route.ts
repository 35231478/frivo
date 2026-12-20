import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logoAssinado } from "@/lib/publico/previa-server";

const NAO = () => new NextResponse(null, { status: 404 });

/**
 * G5: o LOGO da empresa na prévia dos links públicos (Open Graph) e no ícone da aba. Só com a assinatura certa
 * (lib/publico/previa-server); sem ela, a mesma 404, sem dizer se a empresa existe.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const empresaId = q.get("e");
  if (!logoAssinado(empresaId, q.get("s"))) return NAO();
  const e = await prisma.empresa.findUnique({ where: { id: empresaId! }, select: { logo: true } });
  const m = e?.logo ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(e.logo) : null;
  if (!m) return NAO();
  return new NextResponse(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff" },
  });
}
