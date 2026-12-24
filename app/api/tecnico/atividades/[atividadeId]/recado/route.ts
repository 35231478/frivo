import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { gravarRecado } from "@/lib/os/continuidade-server";
import { RECADO_MAX } from "@/lib/os/continuidade";

type Params = { params: Promise<{ atividadeId: string }> };

const corpoSchema = z.object({ texto: z.string().max(RECADO_MAX, `Recado com no máximo ${RECADO_MAX} caracteres.`).nullable() }).strict();

/**
 * A26: PUT { texto } — quem executa ESTA atividade escreve ou corrige o "Recado para a próxima equipe" (vazio apaga),
 * também depois de concluída. No concluir, o recado vai junto (`recadoProxima`). Interno: não sai no relatório.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { atividadeId } = await params;
  // a atividade concluída também aceita (o recado costuma vir no fim); a da OS cancelada, não
  const ctx = await carregarContexto(atorDaSessao(guard.session), atividadeId, { permitirBloqueada: true });
  if (!ctx.ok) return ctx.resposta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await gravarRecado({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, atividadeId, texto: corpo.data.texto });
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
