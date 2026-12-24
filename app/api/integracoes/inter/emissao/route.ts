import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAdminExportacao } from "@/lib/exportacao/acesso";
import { cancelarSobras, encerrarTeste, ErroDoTeste, estadoDaEmissao, iniciarTeste, mudarChave, seguirTeste, type QuemTesta } from "@/lib/financeiro/inter-teste-server";
import { IDS_CHAVES } from "@/lib/financeiro/inter-teste";

/** Um passo fala com o banco no máximo quatro vezes, com 20 s de limite cada */
export const maxDuration = 90;

const MSG_SO_ADMIN = "Só o administrador da empresa testa a emissão e liga as proteções.";
const schema = z.discriminatedUnion("acao", [
  // O custo foi confirmado na janela
  z.object({ acao: z.literal("INICIAR"), confirmo: z.literal(true) }).strict(),
  z.object({ acao: z.enum(["SEGUIR", "ENCERRAR", "CANCELAR"]) }).strict(),
  z.object({ acao: z.literal("CHAVE"), chave: z.enum(IDS_CHAVES), ligar: z.boolean() }).strict(),
]);

/** O administrador conferido no banco (a mesma porta da exportação dos dados) */
async function exigirAdmin() {
  const g = await exigirAdminExportacao();
  return g.ok || g.resposta.status !== 403 ? g : { ok: false as const, resposta: NextResponse.json({ erro: MSG_SO_ADMIN }, { status: 403 }) };
}

/** O teste da emissão do Inter e as chaves da correção: em que pé estão */
export async function GET() {
  const g = await exigirAdmin();
  if (!g.ok) return g.resposta;
  return NextResponse.json(await estadoDaEmissao(g.empresaId));
}

export async function POST(req: NextRequest) {
  const g = await exigirAdmin();
  if (!g.ok) return g.resposta;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const quem: QuemTesta = g.usuario, d = p.data;
  try {
    if (d.acao === "INICIAR") await iniciarTeste(g.empresaId, quem);
    else if (d.acao === "SEGUIR") await seguirTeste(g.empresaId);
    else if (d.acao === "ENCERRAR") await encerrarTeste(g.empresaId);
    else if (d.acao === "CANCELAR") await cancelarSobras(g.empresaId);
    else if (d.acao === "CHAVE") await mudarChave(g.empresaId, d.chave, d.ligar, quem);
  } catch (e) {
    if (!(e instanceof ErroDoTeste)) throw e;
    return NextResponse.json({ erro: e.message, estado: await estadoDaEmissao(g.empresaId) }, { status: e.status });
  }
  return NextResponse.json(await estadoDaEmissao(g.empresaId));
}
