import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { envioRelatorioSchema } from "@/lib/projetos/relatorio";
import { enviarRelatorio } from "@/lib/projetos/relatorio-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** POST { canal, de?, ate? } — envia o relatório da obra ao cliente (WhatsApp, e-mail ou link), com a trilha. Projetos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = envioRelatorioSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { id } = await params;
  const { canal, de, ate } = parsed.data;
  return tratar(async () => NextResponse.json(await enviarRelatorio(guard.session.user!.empresaId, id, canal, { de, ate }, new URL(req.url).origin, quemDa(guard.session))));
}
