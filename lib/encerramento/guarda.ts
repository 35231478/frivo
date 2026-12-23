import { NextResponse } from "next/server";
import { exigirAdminExportacao } from "@/lib/exportacao/acesso";
import { MSG_SO_ADMIN_ENCERRA } from "@/lib/encerramento/regras";

/** A porta das rotas do encerramento: a mesma da exportação (administrador conferido no banco), com a mensagem daqui */
export async function exigirAdminEncerramento(): ReturnType<typeof exigirAdminExportacao> {
  const g = await exigirAdminExportacao();
  return g.ok || g.resposta.status !== 403 ? g : { ok: false, resposta: NextResponse.json({ erro: MSG_SO_ADMIN_ENCERRA }, { status: 403 }) };
}
