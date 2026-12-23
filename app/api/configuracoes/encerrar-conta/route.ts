import { NextRequest, NextResponse, after } from "next/server";
import { exigirAdminEncerramento } from "@/lib/encerramento/guarda";
import { pedirEncerramento } from "@/lib/encerramento/servidor";
import { enviarDoEncerramento } from "@/lib/encerramento/email";
import { regravarSessaoAtual } from "@/lib/acesso/sessao-cookie";
import { erroNoCampo } from "@/lib/forms/erros-server";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * LGPD: encerrar a conta. POST { nomeEmpresa, confirmacao }: só o administrador, com o nome da empresa digitado e a senha
 * (ou o código da verificação em duas etapas). A sessão de quem pediu continua, já em somente leitura; as outras caem.
 */
export async function POST(req: NextRequest) {
  const g = await exigirAdminEncerramento();
  if (!g.ok) return g.resposta;
  const corpo = (await req.json().catch(() => null)) as { nomeEmpresa?: unknown; confirmacao?: unknown } | null;
  const r = await pedirEncerramento({ empresaId: g.empresaId, usuario: g.usuario, nomeEmpresa: corpo?.nomeEmpresa, confirmacao: corpo?.confirmacao });
  if (!r.ok) return r.campo ? erroNoCampo(r.campo, r.erro, r.status) : NextResponse.json({ erro: r.erro }, { status: r.status, headers: SEM_CACHE });
  const { empresaId, usuario } = g;
  after(() => enviarDoEncerramento(empresaId, { tipo: "pedido", por: usuario.nome, reativarAte: r.reativarAte }));
  const res = NextResponse.json({ ok: true, reativarAte: r.reativarAte.toISOString() }, { headers: SEM_CACHE });
  await regravarSessaoAtual(req, res, (t) => ({ ...t, contaEncerrando: true }));
  return res;
}
