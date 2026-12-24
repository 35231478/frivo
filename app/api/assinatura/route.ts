import { NextRequest } from "next/server";
import { ErroAssinatura, aplicarCupom, assinar, cancelarAssinatura, comecarTeste, exigirAssinaturaLiberada, reativarAssinatura, telaDaAssinatura } from "@/lib/assinatura/servidor";
import { salvarDadosDeFaturamento } from "@/lib/assinatura/faturamento";
import { previaDoCupom } from "@/lib/assinatura/cupons-servidor";
import { guardaDaAssinatura, responderAssinatura } from "@/lib/assinatura/rotas";

/**
 * A assinatura da empresa da sessão (Configurações › Plano e faturamento). Só o administrador da empresa.
 * GET: situação, planos e faturas. POST { acao: "teste", planoId } começa o teste grátis (sem cartão);
 * POST { acao: "assinar", planoId, forma } assina ou troca de plano ou de forma. Os dois aceitam { cupom }.
 * POST { acao: "conferir-cupom", cupom } devolve a prévia (preço cheio, desconto, até quando) sem usar o cupom;
 * POST { acao: "aplicar-cupom", cupom } usa o cupom no teste ou na assinatura em andamento.
 * POST { acao: "cancelar", motivo? } cancela: uso até o fim do mês pago, depois somente leitura; o dono do Frivo é avisado.
 * POST { acao: "dados-faturamento", nome, cnpj, emailCobranca, cep, endereco… } grava quem é cobrado e quem recebe a cobrança.
 * POST { acao: "reativar" } desfaz o cancelamento enquanto a empresa ainda tem acesso. Liberada mesmo com a assinatura em
 * atraso (lib/assinatura/bloqueio): é por aqui que a empresa volta a pagar.
 * Só existe com a cobrança ligada e para a empresa que o Frivo ligou (lib/assinatura/ligada); senão, 404.
 */
export async function GET() {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  return responderAssinatura(async () => {
    await exigirAssinaturaLiberada(g.session.user.empresaId);
    return telaDaAssinatura(g.session.user.empresaId);
  });
}

export async function POST(req: NextRequest) {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  const corpo = ((await req.json().catch(() => ({}))) ?? {}) as { acao?: unknown; planoId?: unknown; forma?: unknown; cupom?: unknown; motivo?: unknown };
  const empresaId = g.session.user.empresaId;
  const autor = g.session.user.name ?? null;
  return responderAssinatura(async () => {
    await exigirAssinaturaLiberada(empresaId);
    if (corpo.acao === "teste") return comecarTeste(empresaId, corpo.planoId, new Date(), corpo.cupom, autor);
    if (corpo.acao === "assinar") return assinar(empresaId, corpo, new Date(), autor);
    if (corpo.acao === "conferir-cupom") return previaDoCupom(empresaId, corpo.cupom);
    if (corpo.acao === "aplicar-cupom") {
      await aplicarCupom(empresaId, corpo.cupom, "EMPRESA", autor);
      return telaDaAssinatura(empresaId);
    }
    if (corpo.acao === "cancelar") {
      await cancelarAssinatura(empresaId, "EMPRESA", autor, new Date(), { motivo: corpo.motivo });
      return telaDaAssinatura(empresaId);
    }
    if (corpo.acao === "reativar") return reativarAssinatura(empresaId, autor);
    if (corpo.acao === "dados-faturamento") {
      await salvarDadosDeFaturamento(empresaId, corpo, autor);
      return telaDaAssinatura(empresaId);
    }
    throw new ErroAssinatura("Ação inválida. Atualize a página e tente de novo.", 400);
  });
}
