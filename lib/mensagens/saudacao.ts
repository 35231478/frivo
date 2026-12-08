/**
 * A saudação de toda mensagem ao cliente (WhatsApp, mailto e e-mail): "Olá, Ana." com o primeiro nome; sem nome,
 * "Olá." Sem "Prezado(a)" e sem exclamação (Varredura EML-03, EML-04 e EML-07).
 */
export function saudacao(nome?: string | null): string {
  const primeiro = (nome ?? "").trim().split(/\s+/)[0];
  return primeiro ? `Olá, ${primeiro}.` : "Olá.";
}
