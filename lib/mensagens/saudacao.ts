/**
 * A saudação de toda mensagem ao cliente (WhatsApp, mailto e e-mail): "Olá, Ana." com o primeiro nome; sem nome,
 * "Olá." Sem "Prezado(a)" e sem exclamação (Varredura EML-03, EML-04 e EML-07). G6: o tratamento fica junto do nome
 * ("Olá, Seu Jorge.", "Olá, Dra. Paula."), nunca só "Olá, Seu."
 */
const TRATAMENTO = /^(seu|sr\.?|sra\.?|srta\.?|dona|d\.|dr\.?|dra\.?|prof\.?|profa\.?|eng\.?|enga\.?)$/i;

export function saudacao(nome?: string | null): string {
  const [primeiro, segundo] = (nome ?? "").trim().split(/\s+/);
  if (!primeiro) return "Olá.";
  const nomeDito = segundo && TRATAMENTO.test(primeiro) ? `${primeiro} ${segundo}` : primeiro;
  return `Olá, ${nomeDito.replace(/\.$/, "")}.`;
}
