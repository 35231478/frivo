import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { ErroIA } from "@/lib/ia/assistente";
import { conferirLimites, ErroConversa } from "@/lib/ia/orcamento/conversa-server";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { ErroLeituraEdital, lerEdital, registrarUsoEdital } from "@/lib/licitacoes/leitura-servidor";

// A leitura de um edital longo demora: o mesmo prazo da lista de materiais do orçamento
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/licitacoes/[id]/edital/ler — lê o PDF do edital e guarda os achados como sugeridos (nada muda na licitação
 * até a pessoa aceitar). Pede Licitações › Editar, o módulo Licitações (middleware) e o módulo Frivo IA; respeita os
 * limites de gasto. O uso vai para ia_uso.
 */
export async function POST(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  if (!(await temModulo(u.empresaId, MODULO_IA))) {
    return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });
  }
  const l = await prisma.licitacao.findFirst({ where: { id, empresaId: u.empresaId }, select: { numero: true } });
  if (!l) return NextResponse.json({ erro: "Licitação não encontrada. Atualize a página." }, { status: 404 });
  const limite = await conferirLimites(u.empresaId, u.id);
  if (limite) return NextResponse.json({ erro: limite.erro }, { status: limite.status });

  const inicio = Date.now();
  try {
    const r = await lerEdital({ empresaId: u.empresaId, usuarioId: u.id, licitacaoId: id });
    await registrarUsoEdital({ empresaId: u.empresaId, usuarioId: u.id, numero: l.numero, duracaoMs: Date.now() - inicio, resultado: r });
    return NextResponse.json({ achados: r.achados, cortada: r.cortada }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroLicitacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    if (e instanceof ErroConversa) {
      await registrarUsoEdital({
        empresaId: u.empresaId, usuarioId: u.id, numero: l.numero, duracaoMs: Date.now() - inicio, erro: e.motivo,
        resultado: e instanceof ErroLeituraEdital ? e.cobrado : undefined,
      });
      return NextResponse.json({ erro: e.message }, { status: e.status });
    }
    if (e instanceof ErroIA) return NextResponse.json({ erro: e.message }, { status: e.status });
    console.error("[licitacao-edital] leitura:", e);
    await registrarUsoEdital({ empresaId: u.empresaId, usuarioId: u.id, numero: l.numero, duracaoMs: Date.now() - inicio, erro: e instanceof Error ? e.message : "erro" });
    return NextResponse.json({ erro: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
  }
}
