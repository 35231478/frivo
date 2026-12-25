import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { colarEtiquetaQr } from "@/lib/tecnico/qr-na-ficha-server";

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({
  /** A atividade em que o técnico abriu a ficha (o equipamento tem de estar nela) */
  atividadeId: z.string().min(1).max(64),
  /** O que o leitor leu: a URL da etiqueta, o token ou o código */
  valor: z.string().trim().min(1).max(500),
  /** A pessoa confirmou: a etiqueta que ainda não existe é criada com o valor lido */
  criar: z.boolean().optional(),
}).strict();

/**
 * P-11 (g3-35): "Colar etiqueta QR" na ficha do equipamento, no app do técnico. A MESMA permissão de vincular QR no
 * escritório (POST /api/equipamentos/[id]/qrcode: Equipamentos › Editar ou Criar, com o módulo QR Codes) e o mesmo
 * serviço (lib/qrcodes/regras › vincularQrcode); pelo app, só equipamento de uma atividade do técnico (o contexto da
 * execução confere o escopo e o vínculo) e nunca a etiqueta de outro equipamento. Com sinal, a resposta vem na hora; sem
 * sinal, a mesma gravação sobe pela fila do app (lib/tecnico/sync › "colarEtiquetaQr").
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["equipamentos", "editar"], ["equipamentos", "criar"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  const semQr = await exigirModuloNaApi(empresaId, "qrcodes");
  if (semQr) return semQr;
  const { id } = await params;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  // Como as outras ações da ficha (foto, ler etiqueta): só com a atividade aberta e o equipamento nela
  const ctx = await carregarContexto(atorDaSessao(session), parsed.data.atividadeId, { equipamentoId: id });
  if (!ctx.ok) return ctx.resposta;

  const r = await colarEtiquetaQr(ctx, id, parsed.data.valor, session.user.name ?? "usuário", parsed.data.criar);
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.perguntar && { perguntar: true }) }, { status: r.status });
  return NextResponse.json(r.dados, { headers: { "Cache-Control": "private, no-store" } });
}
