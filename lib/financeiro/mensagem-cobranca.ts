/**
 * A cobrança que vai pelo WhatsApp (e pelo e-mail aberto à mão), formal como as outras mensagens ao cliente
 * ("Prezados,": quem recebe é a empresa cliente). Leva o que está sendo cobrado, o valor, o vencimento, como pagar (a
 * linha digitável do boleto; sem boleto, a chave PIX da empresa) e quem cobra. Antes ia só "Prezado(a) {cliente},
 * lembramos que há uma pendência financeira... Entre em contato para regularização." (Varredura EML-09).
 */
export function mensagemCobranca(d: {
  cliente: string; descricao: string; valor: string; vencimento: string;
  linhaDigitavel?: string | null; pix?: string | null; empresa?: string | null; vencida?: boolean;
}): string {
  const situacao = d.vencida ? `venceu em ${d.vencimento} e está em aberto` : `vence em ${d.vencimento}`;
  const linhas = [
    "Prezados,",
    "",
    `A cobrança de ${d.descricao.trim()}, no valor de ${d.valor}, ${situacao}.`,
  ];
  const linha = d.linhaDigitavel?.trim();
  const pix = d.pix?.trim();
  if (linha) linhas.push("", `Linha digitável do boleto: ${linha}`);
  else if (pix) linhas.push("", `Chave PIX: ${pix}`);
  linhas.push("", "Se o pagamento já foi feito, desconsidere esta mensagem.");
  const empresa = d.empresa?.trim();
  if (empresa) linhas.push("", empresa);
  return linhas.join("\n");
}
