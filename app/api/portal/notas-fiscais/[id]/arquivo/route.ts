import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { arquivoNotaDoCliente } from "@/lib/portal/notas-portal-server";
import {
  MSG_NOTA_NAO_ENCONTRADA, MSG_NOTA_SEM_PERMISSAO, MSG_NOTA_SEM_RESPOSTA, tipoDoArquivo,
} from "@/lib/portal/notas-portal";

/**
 * PC2-18: o PDF (DANFSE) ou o XML da nota fiscal no portal. Só a nota da empresa E do cliente da sessão, de
 * produção e autorizada, com a permissão de ver o financeiro (o Usuário de local não tem). O arquivo vem do
 * PlugNotas pelo servidor, com o token, que nunca vai para o navegador.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId, "financeiro");
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.verFinanceiro) return NextResponse.json({ erro: MSG_NOTA_SEM_PERMISSAO }, { status: 403 });

  const { id } = await params;
  const tipo = tipoDoArquivo(new URL(req.url).searchParams.get("tipo"));
  try {
    const a = await arquivoNotaDoCliente(sessao.user.empresaId, sessao.user.clienteId, id, tipo);
    if (!a) return NextResponse.json({ erro: MSG_NOTA_NAO_ENCONTRADA }, { status: 404 });
    return new Response(Buffer.from(a.bytes), {
      headers: {
        "Content-Type": a.contentType,
        "Content-Disposition": `${tipo === "pdf" ? "inline" : "attachment"}; filename="${a.nome}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof ErroPlugNotas) return NextResponse.json({ erro: MSG_NOTA_SEM_RESPOSTA }, { status: 502 });
    throw e;
  }
}
