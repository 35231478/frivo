import { NextRequest, NextResponse, after } from "next/server";
import { exigirAdminExportacao } from "@/lib/exportacao/acesso";
import { ehParte } from "@/lib/exportacao/arquivos";
import { confirmarIdentidade } from "@/lib/acesso/confirmar-identidade";
import { avisarAdministradores } from "@/lib/exportacao/completa-avisos";
import { PARTE_COMPLETA } from "@/lib/exportacao/segundo-plano-regras";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { ErroExportacao, gerarExportacao, limparVencidas, listarExportacoes, pedirExportacao } from "@/lib/exportacao/segundo-plano";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** A geração roda depois da resposta (`after`), dentro do limite desta função na Vercel */
export const maxDuration = 300;

const SEM_CACHE = { "Cache-Control": "private, no-store" };

/** As últimas exportações da empresa: situação, link enquanto vale e quem baixou. Apaga as partes das vencidas. */
export async function GET() {
  const g = await exigirAdminExportacao();
  if (!g.ok) return g.resposta;
  await limparVencidas(g.empresaId);
  return NextResponse.json({ exportacoes: await listarExportacoes(g.empresaId) }, { headers: SEM_CACHE });
}

/**
 * Pede uma exportação: POST { parte: "tudo"|"cadastros"|"operacao"|"financeiro", comFotos: boolean }. Responde na hora
 * (202) e gera em segundo plano; a tela acompanha pelo GET. Só o administrador, só a empresa da sessão.
 *
 * LGPD: { parte: "completa", comFotos, confirmacao } é a exportação completa (salário, folha e documentos). Pede a senha
 * de novo, ou o código da verificação em duas etapas, fica no histórico e avisa os outros administradores.
 */
export async function POST(req: NextRequest) {
  const g = await exigirAdminExportacao();
  if (!g.ok) return g.resposta;
  const corpo = (await req.json().catch(() => ({}))) as { parte?: unknown; comFotos?: unknown; confirmacao?: unknown };
  const parte = corpo.parte ?? "tudo";
  if (parte === PARTE_COMPLETA) {
    const c = await confirmarIdentidade(g.usuario.id, corpo.confirmacao);
    if (!c.ok) return c.campo ? erroNoCampo(c.campo, c.erro, c.status) : NextResponse.json({ erro: c.erro }, { status: c.status, headers: SEM_CACHE });
  } else if (!ehParte(parte)) return NextResponse.json({ erro: "Parte inválida. Atualize a página e tente de novo." }, { status: 400, headers: SEM_CACHE });
  const comFotos = corpo.comFotos === true && (parte === PARTE_COMPLETA || parte === "tudo" || parte === "operacao");
  try {
    const { id } = await pedirExportacao({ empresaId: g.empresaId, usuario: g.usuario, parte, comFotos });
    if (parte === PARTE_COMPLETA) after(() => avisarAdministradores(id, g.empresaId));
    after(() => gerarExportacao(id, g.empresaId));
    return NextResponse.json({ id }, { status: 202, headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroExportacao) return NextResponse.json({ erro: e.message }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}
