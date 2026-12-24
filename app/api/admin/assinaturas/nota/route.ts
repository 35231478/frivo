import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { SEM_CACHE, responderAssinatura } from "@/lib/assinatura/rotas";
import { buscarServicos, ligarNota, painelDaNota, reenviarConfigNota, salvarConfigNota, tentarNotaDeNovo } from "@/lib/assinatura/nota-servidor";
import { ErroAssinatura } from "@/lib/assinatura/erro";

/** Ligar, desligar e salvar falam com o Asaas assinatura por assinatura. */
export const maxDuration = 120;

/**
 * Nota fiscal da mensalidade (área do dono do Frivo): a configuração, o que falta, as notas recusadas com o motivo.
 * ?servico=texto busca na lista de serviços da prefeitura, no Asaas.
 */
export async function GET(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const busca = req.nextUrl.searchParams.get("servico");
  return responderAssinatura<unknown>(() => (busca === null ? painelDaNota() : buscarServicos(busca)));
}

/** Salva a configuração. Em branco fica em branco: nenhum valor fiscal é preenchido pelo sistema. */
export async function PUT(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const corpo = await req.json().catch(() => ({}));
  let erros: object | null = null;
  const r = await responderAssinatura(async () => {
    const s = await salvarConfigNota(corpo ?? {}, g.session.user?.name ?? null);
    if (!s.ok) { erros = s.erros; return null; }
    return s.painel;
  });
  return erros ? NextResponse.json({ erro: "Confira os campos destacados.", erros }, { status: 400, headers: SEM_CACHE }) : r;
}

/** { acao: "ligar" | "desligar" | "reenviar" | "tentar", cobrancaId? }. */
export async function POST(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const corpo = (await req.json().catch(() => ({}))) as { acao?: unknown; cobrancaId?: unknown };
  const autor = g.session.user?.name ?? null;
  return responderAssinatura(() => {
    switch (corpo?.acao) {
      case "ligar": return ligarNota(true, autor);
      case "desligar": return ligarNota(false, autor);
      case "reenviar": return reenviarConfigNota();
      case "tentar": return tentarNotaDeNovo(corpo.cobrancaId, autor);
      default: throw new ErroAssinatura("Ação inválida. Atualize a página e tente de novo.", 400);
    }
  });
}
