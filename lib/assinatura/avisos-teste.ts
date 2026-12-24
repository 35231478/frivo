/**
 * Os avisos do fim do teste grátis por e-mail: faltando 7, 3 e 1 dia (hoje conta; 1 = o último dia), um e-mail de cada,
 * para os administradores ativos da empresa. No sistema, a faixa do topo avisa todos os dias da última semana.
 *
 * O remetente é o do Frivo (FRIVO_EMAIL_API_KEY e FRIVO_EMAIL_REMETENTE, Resend, cadastrados pelo Edione na Vercel).
 * Sem eles, usa o e-mail que a própria empresa configurou; sem nenhum, o aviso fica só no sistema (e o cron conta).
 * Cada aviso é marcado ANTES de sair (avisos_teste), para dois crons ao mesmo tempo não mandarem dois e-mails.
 * O dia em que o cron não rodou não come o aviso: ele sai na próxima rodada, com os dias que faltam de verdade.
 */
import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmailInterno } from "@/lib/email";
import { mandarPeloProvedor, soCorreioForaDoAr } from "@/lib/email-provedor";
import { escaparHtml } from "@/lib/email-templates";
import { registrarUsoServico } from "@/lib/custos/registrar";
import { DIAS_AVISO_FIM_DO_TESTE, dataBR } from "@/lib/assinatura/regras";
import { chaveDiaCivil, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { cobrancaLigada } from "@/lib/assinatura/ligada";

export type EnviarEmail = (empresaId: string, para: string, assunto: string, html: string) => Promise<{ ok: boolean; erro?: string }>;

/** O e-mail do Frivo (remetente da casa) ou, sem ele, o da empresa. */
export const enviarEmailDoFrivo: EnviarEmail = async (empresaId, para, assunto, html) => {
  const chave = process.env.FRIVO_EMAIL_API_KEY?.trim();
  const remetente = process.env.FRIVO_EMAIL_REMETENTE?.trim();
  if (!chave || !remetente) return enviarEmailInterno(empresaId, para, assunto, html);
  try {
    const res = await mandarPeloProvedor(chave, { from: `Frivo <${remetente}>`, to: para, subject: assunto, html });
    if (!res.ok) return res;
    // O e-mail saiu pela conta do Frivo: entra no custo da empresa (painel do dono, Custos)
    await registrarUsoServico({ empresaId, item: "email-frivo" });
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Erro no envio." };
  }
};

/** O texto do aviso. `dias` = os dias que faltam, hoje contando (1 = hoje é o último dia). */
export function emailDoFimDoTeste(empresa: string, testeAte: string, dias: number, link: string) {
  const quando = dias === 1 ? "termina hoje" : `termina em ${dias} dias`;
  const assunto = `Frivo: o teste grátis ${quando}`;
  const html = [
    `<p>O teste grátis da ${escaparHtml(empresa)} no Frivo vai até ${dataBR(testeAte)}.</p>`,
    `<p>Para continuar usando sem interrupção, escolha o plano e a forma de pagamento (cartão, Pix ou boleto) em Configurações › Plano e faturamento.</p>`,
    link ? `<p><a href="${escaparHtml(link)}">Abrir Plano e faturamento</a></p>` : "",
    `<p>Sem assinatura, depois do teste o sistema fica somente leitura, com a exportação liberada. Nenhum dado é apagado.</p>`,
  ].join("");
  return { assunto, html };
}

/**
 * Os avisos que já deviam ter saído e não saíram, com `faltam` dias (hoje conta). Só os que cabem no teste da empresa: o
 * teste curto (de 5 dias) nunca teve o aviso dos 7. Dois atrasados saem num e-mail só. Vazio = nada a mandar hoje.
 */
export function avisosDevidos(faltam: number, jaSairam: number[], diasDoTeste: number): number[] {
  if (faltam < 1) return [];
  const passaram = DIAS_AVISO_FIM_DO_TESTE.filter((d) => d >= faltam && (d === faltam || d <= diasDoTeste));
  // O aviso mais novo já saiu: os de antes dele não voltam
  const ultimo = Math.min(...passaram);
  return passaram.length && !jaSairam.includes(ultimo) ? passaram.filter((d) => !jaSairam.includes(d)) : [];
}

/**
 * O cron diário: manda os avisos do dia. Só para a assinatura ainda em teste (não assinou); quem já assinou não recebe
 * "assine". Devolve quantos avisos saíram, quantos ficaram só no sistema (sem e-mail configurado ou com erro).
 */
export async function avisarFimDoTeste(agora: Date = new Date(), enviar: EnviarEmail = enviarEmailDoFrivo) {
  // Sem a cobrança ligada não há o que assinar: nenhum aviso
  if (!cobrancaLigada()) return { avisosEnviados: 0, avisosSoNoSistema: 0 };
  const emTeste = await prisma.assinaturaFrivo.findMany({
    where: { situacao: "TESTE", testeAte: { not: null }, empresa: { ativo: true } },
    select: { id: true, empresaId: true, criadoEm: true, testeDesde: true, testeAte: true, avisosTeste: true, empresa: { select: { nome: true, nomeFantasia: true } } },
  });
  let enviados = 0, semEmail = 0;
  const link = baseUrl() ? `${baseUrl()}/configuracoes/assinatura` : "";
  for (const a of emTeste) {
    const faltam = (diasAteDiaCivil(a.testeAte!, agora) ?? -1) + 1;
    // Sem o início gravado (assinatura antiga), vale o dia em que ela foi criada
    const diasDoTeste = Math.round((a.testeAte!.getTime() - (a.testeDesde ?? hojeDiaCivil(a.criadoEm)).getTime()) / 86_400_000) + 1;
    const devidos = avisosDevidos(faltam, a.avisosTeste, diasDoTeste);
    if (!devidos.length) continue;
    // Marca antes de mandar: só um cron leva este aviso
    const marcou = await prisma.assinaturaFrivo.updateMany({
      where: { id: a.id, NOT: { avisosTeste: { hasSome: devidos } } },
      data: { avisosTeste: { push: devidos } },
    });
    if (!marcou.count) continue;
    const admins = await prisma.usuario.findMany({ where: { empresaId: a.empresaId, ativo: true, role: "ADMIN" }, select: { email: true } });
    const { assunto, html } = emailDoFimDoTeste(a.empresa.nomeFantasia || a.empresa.nome, chaveDiaCivil(a.testeAte!), faltam, link);
    const envios = [];
    for (const { email } of admins) envios.push(await enviar(a.empresaId, email, assunto, html));
    if (envios.some((r) => r.ok)) enviados++; else semEmail++;
    // sem-empresa: rotina do Frivo; a assinatura é a que acabou de ser marcada acima
    if (soCorreioForaDoAr(envios)) await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, avisosTeste: { equals: [...a.avisosTeste, ...devidos] } }, data: { avisosTeste: a.avisosTeste } });
  }
  return { avisosEnviados: enviados, avisosSoNoSistema: semEmail };
}
