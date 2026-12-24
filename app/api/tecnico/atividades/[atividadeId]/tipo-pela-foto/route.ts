import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao, carregarContexto } from "@/lib/execucao/contexto";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";
import { MSG_CADASTRO_SEM_PERMISSAO, permissaoEquipamento } from "@/lib/tecnico/permissao-equipamento";
import type { Permissoes } from "@/lib/permissoes";
import { carregarRegrasTipo } from "@/lib/execucao/tipo-sugestao-server";
import { MSG_FOTO_TIPO_DESLIGADA } from "@/lib/tecnico/tipo-sugestao";
import { ErroOcr } from "@/lib/ocr-ia";
import { lerTipoPelaFoto } from "@/lib/equipamento-ocr";

// Duas tentativas de 20s no pior caso (SDK com maxRetries: 1) — o mesmo da leitura da etiqueta
export const maxDuration = 60;

type Params = { params: Promise<{ atividadeId: string }> };

/**
 * A16 (segunda rodada, item 8): cadastro em campo, o TIPO pela foto do aparelho — só quando o app está na dúvida
 * (modelo desconhecido, etiqueta sem tipo). Nada é salvo aqui: o técnico confere. Mesmas guardas da leitura da
 * etiqueta (quem executa ESTA atividade, com "Permitir cadastrar equipamento em campo"), mais as regras do tipo da
 * empresa ligadas com "foto do aparelho". Erros voltam como { erro, fallback: true }: o app segue com as sugestões.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { atividadeId } = await params;
  const ctx = await carregarContexto(atorDaSessao(guard.session), atividadeId);
  if (!ctx.ok) return ctx.resposta;
  if (!(await carregarConfigApp(ctx.empresaId)).cadastrarEquipamento) return NextResponse.json({ erro: MSG_CADASTRO_DESLIGADO, fallback: true }, { status: 403 });
  // P-05: o cadastro em campo é de quem tem "Equipamentos › Criar"
  if (!permissaoEquipamento(guard.session.user.permissoes as Permissoes, guard.session.user.role).criar) return NextResponse.json({ erro: MSG_CADASTRO_SEM_PERMISSAO, fallback: true }, { status: 403 });
  const regras = await carregarRegrasTipo(ctx.empresaId);
  if (!regras.ligado || !regras.fotoDoAparelho) return NextResponse.json({ erro: MSG_FOTO_TIPO_DESLIGADA, fallback: true }, { status: 403 });

  const body = await req.json().catch(() => null);
  try {
    return NextResponse.json(await lerTipoPelaFoto(body?.imagem, ctx.empresaId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    const erro = e instanceof ErroOcr ? e : new ErroOcr("Não foi possível ler a foto. Tente outra foto ou preencha à mão.", 500);
    if (!(e instanceof ErroOcr)) console.error("Tipo pela foto (app do colaborador) falhou", e);
    return NextResponse.json({ erro: erro.message, fallback: true }, { status: erro.status });
  }
}
