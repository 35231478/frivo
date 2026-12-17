import { NextRequest, NextResponse } from "next/server";
import { assinarTokenAviso, credencialBasic, mesmoSegredo } from "@/lib/bancos/itau-regras";
import { segredoDoAvisoItau } from "@/lib/bancos/itau";

/** Quanto vale o token que damos ao Itaú (5 min, como o dele) */
const VALIDADE_S = 300;

/**
 * OAuth2 do aviso de pagamento do Itaú (webhook_oauth_url): o Itaú manda Basic client_id:client_secret (os que
 * registramos com o aviso; o client_id é a integração) e grant_type=client_credentials, e recebe o token que vai no
 * aviso. Credencial errada: 401, sem dizer o que estava errado. Pública no middleware (/api/webhooks).
 */
export async function POST(req: NextRequest) {
  const cred = credencialBasic(req.headers.get("authorization"));
  const corpo = await req.text().catch(() => "");
  const tipo = new URLSearchParams(corpo).get("grant_type") ?? (() => { try { return JSON.parse(corpo)?.grant_type; } catch { return null; } })();
  if (tipo !== "client_credentials") return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
  const integ = cred ? await segredoDoAvisoItau(cred.id) : null;
  if (!cred || !integ || !mesmoSegredo(cred.segredo, integ.segredo)) return NextResponse.json({ error: "invalid_client" }, { status: 401 });
  const access_token = assinarTokenAviso(cred.id, integ.segredo, Date.now() + VALIDADE_S * 1000);
  return NextResponse.json({ access_token, token_type: "Bearer", expires_in: VALIDADE_S }, { headers: { "Cache-Control": "no-store" } });
}
