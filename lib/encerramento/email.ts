/**
 * Os e-mails do encerramento da conta, para os administradores ativos. O remetente é o do Frivo (FRIVO_EMAIL_API_KEY e
 * FRIVO_EMAIL_REMETENTE, os mesmos nomes da assinatura do Frivo). Sem eles, sai pelo e-mail que a empresa configurou.
 */
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmailInterno } from "@/lib/email";
import { montarEmailHtml } from "@/lib/email-templates";
import { dataBR } from "@/lib/encerramento/regras";

export type EnviarEmail = (empresaId: string, para: string, assunto: string, html: string) => Promise<{ ok: boolean; erro?: string }>;

const enviarEmailDoFrivo: EnviarEmail = async (empresaId, para, assunto, html) => {
  const chave = process.env.FRIVO_EMAIL_API_KEY?.trim(), remetente = process.env.FRIVO_EMAIL_REMETENTE?.trim();
  if (!chave || !remetente) return enviarEmailInterno(empresaId, para, assunto, html);
  const r = await new Resend(chave).emails.send({ from: `Frivo <${remetente}>`, to: para, subject: assunto, html });
  return r.error ? { ok: false, erro: r.error.message } : { ok: true };
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const quando = (faltam: number) => (faltam === 0 ? "termina hoje" : faltam === 1 ? "termina amanhã" : `termina em ${faltam} dias`);

export type MensagemDoEncerramento = { tipo: "pedido"; por: string; reativarAte: Date } | { tipo: "aviso"; faltam: number; reativarAte: Date } | { tipo: "reativada"; por: string };

export function textoDoEmail(m: MensagemDoEncerramento, empresa: string): { assunto: string; corpo: string; botao: string } {
  const nome = esc(empresa);
  if (m.tipo === "reativada") {
    return { assunto: "Conta reativada", corpo: `<p>A conta de <strong>${nome}</strong> no Frivo foi reativada por ${esc(m.por)}.</p><p>Os usuários, os colaboradores e os clientes do portal voltam a entrar.</p>`, botao: "Abrir o Frivo" };
  }
  const ate = dataBR(m.reativarAte);
  if (m.tipo === "pedido") {
    return {
      assunto: "Conta em encerramento",
      corpo: `<p>O encerramento da conta de <strong>${nome}</strong> no Frivo foi pedido por ${esc(m.por)}.</p>` +
        `<p>Até ${ate}, o administrador consulta os dados, gera o Backup da conta e pode reativar. Os outros acessos estão bloqueados.</p>`,
      botao: "Reativar conta",
    };
  }
  return {
    assunto: `Encerramento da conta: o prazo ${quando(m.faltam)}`,
    corpo: `<p>O prazo para reativar a conta de <strong>${nome}</strong> no Frivo ${quando(m.faltam)} (${ate}).</p>` +
      `<p>Depois dessa data, ninguém mais entra e os dados pessoais entram na lista de exclusão. Notas e registros fiscais ficam guardados pelo prazo da lei.</p>` +
      `<p>Gere o Backup da conta antes do fim do prazo.</p>`,
    botao: "Abrir Encerrar conta",
  };
}

/** Manda aos administradores ativos e devolve quantos receberam. Nunca lança: o encerramento não depende do e-mail. */
export async function enviarDoEncerramento(empresaId: string, m: MensagemDoEncerramento, enviar: EnviarEmail = enviarEmailDoFrivo): Promise<number> {
  try {
    const [empresa, admins] = await Promise.all([
      prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
      prisma.usuario.findMany({ where: { empresaId, ativo: true, role: "ADMIN" }, select: { email: true } }),
    ]);
    if (!empresa) return 0;
    const t = textoDoEmail(m, empresa.nomeFantasia || empresa.nome);
    const html = montarEmailHtml({ empresa: { nome: "Frivo" }, corpoHtml: t.corpo, botaoLabel: t.botao, botaoUrl: `${baseUrl()}/configuracoes?secao=encerrar-conta` });
    const r = await Promise.all(admins.filter((a) => a.email.trim()).map((a) => enviar(empresaId, a.email.trim(), t.assunto, html).catch(() => ({ ok: false }))));
    return r.filter((x) => x.ok).length;
  } catch (e) {
    console.error("[encerramento] e-mail", (e as Error)?.name);
    return 0;
  }
}
