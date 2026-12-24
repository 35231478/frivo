/**
 * O remetente FIXO de um modelo de e-mail. O provedor só envia por um domínio verificado: o e-mail fixo tem de ser do
 * mesmo domínio do remetente de Configurações › E-mail. Puro: a tela avisa antes, e o servidor confere de novo.
 */
const EMAIL = /^[^\s@<>"',;:]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

/** "Clima <aviso@clima.com.br>" ou "aviso@clima.com.br" → "clima.com.br" */
export function dominioDoEmail(email: string | null | undefined): string | null {
  const m = /@([^\s@>]+)>?\s*$/.exec(email ?? "");
  return m ? m[1].toLowerCase() : null;
}

/** Por que este e-mail não pode ser o remetente (null = pode) */
export function motivoNaoUsarRemetente(fixo: string, remetenteDaEmpresa: string | null | undefined): string | null {
  const e = fixo.trim();
  if (!e) return "Informe o e-mail fixo.";
  if (!EMAIL.test(e)) return "E-mail inválido: confira o endereço.";
  const dominio = dominioDoEmail(remetenteDaEmpresa);
  if (!dominio) return "Sem remetente em Configurações › E-mail. Preencha-o antes de usar um e-mail fixo.";
  if (dominioDoEmail(e) !== dominio) return `Use um e-mail de @${dominio}, o domínio verificado em Configurações › E-mail.`;
  return null;
}

/**
 * O "De" do e-mail: o nome e o endereço. Sem nome configurado, vale o nome da empresa (o cliente via só o endereço).
 * Nome com vírgula, ponto ou outro sinal vai entre aspas: sem elas, "Polar Ltda." ou "Silva, Souza" quebra o cabeçalho.
 */
export function deQuem(nome: string | null | undefined, endereco: string, empresa?: string | null): string {
  const n = (nome?.trim() || empresa?.trim() || "").replace(/[\r\n]+/g, " ");
  if (!n) return endereco;
  return `${/[()<>[\]:;@\\,."]/.test(n) ? `"${n.replace(/["\\]/g, "\\$&")}"` : n} <${endereco}>`;
}
