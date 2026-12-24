import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaDaEmpresa, contaParaTela, credenciaisDa } from "@/lib/whatsapp/conta-server";
import { ErroMeta, inscreverAppNaWaba, lerNumero, numeroEstaNaWaba } from "@/lib/whatsapp/meta";

/**
 * Configurações › WhatsApp › "Testar conexão": com as credenciais salvas, confere na Meta
 *  1. o token e o phone number id (lê o número e o nome verificado);
 *  2. que o número é da WABA informada;
 *  3. inscreve o app na WABA (sem isso a Meta não manda os avisos ao webhook).
 * O resultado fica gravado (último teste) e volta para a tela, passo a passo.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const conta = await contaDaEmpresa(guard.session.user.empresaId);
  if (!conta) return NextResponse.json({ erro: "Salve o número antes de testar." }, { status: 404 });

  const passos: { passo: string; ok: boolean; detalhe?: string }[] = [];
  const cred = credenciaisDa(conta);
  let numeroExibicao: string | null = null;
  let nomeVerificado: string | null = null;
  if (!cred) {
    passos.push({ passo: "Ler o token salvo", ok: false, detalhe: "O token não pôde ser lido: salve o token de novo." });
  } else {
    try {
      const info = await lerNumero(cred);
      numeroExibicao = info.numeroExibicao;
      nomeVerificado = info.nomeVerificado;
      passos.push({ passo: "Token e número (phone number id)", ok: true, detalhe: [info.numeroExibicao, info.nomeVerificado].filter(Boolean).join(" · ") });
      const naWaba = await numeroEstaNaWaba(cred);
      passos.push({ passo: "O número pertence à conta do WhatsApp Business (WABA)", ok: naWaba, detalhe: naWaba ? undefined : "Este número não está na WABA informada: confira o WABA ID." });
      if (naWaba) {
        await inscreverAppNaWaba(cred);
        passos.push({ passo: "Avisos do webhook ligados para esta WABA", ok: true });
      }
    } catch (e) {
      // O nome do passo que falhou: a ordem é a mesma de cima
      const falhou = ["Token e número (phone number id)", "O número pertence à conta do WhatsApp Business (WABA)", "Avisos do webhook ligados para esta WABA"][passos.length];
      passos.push({ passo: falhou, ok: false, detalhe: e instanceof ErroMeta ? e.message : "Não foi possível falar com a Meta. Tente de novo." });
    }
  }
  const ok = passos.length > 0 && passos.every((p) => p.ok);
  const erro = ok ? null : passos.find((p) => !p.ok)?.detalhe ?? null;
  const salva = await prisma.whatsappConta.update({
    where: { id: conta.id },
    data: { ultimoTesteEm: new Date(), ultimoTesteOk: ok, ultimoTesteErro: erro, ...(numeroExibicao ? { numeroExibicao, nomeVerificado } : {}) },
  });
  const base = (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");
  return NextResponse.json({ ok, passos, conta: contaParaTela(salva, base) });
}
