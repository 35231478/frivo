import { NextRequest, NextResponse } from "next/server";
import { linkPorCodigo, previaPorToken } from "@/lib/relatorio-envio/server";

const NAO = () => new NextResponse(null, { status: 404 });

/**
 * O LOGO da empresa assinante na prévia do link do relatório (Open Graph): a imagem precisa de um endereço próprio
 * (o cadastro guarda o logo como data URL). Só com o código curto ativo (`c`) ou com o token certo do link comprido
 * (`a` + `t`); sem isso, a mesma 404, sem dizer de quem é.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const codigo = q.get("c");
  const achado = codigo ? await linkPorCodigo(codigo) : q.get("a") ? await previaPorToken(q.get("a")!, q.get("t")) : null;
  const logo = achado?.logo ?? null;
  const m = logo ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(logo) : null;
  if (!m) return NAO();
  return new NextResponse(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff" },
  });
}
