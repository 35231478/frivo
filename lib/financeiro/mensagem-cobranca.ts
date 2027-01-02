import { saudacao } from "@/lib/mensagens/saudacao";
/**
 * A cobrança que vai pelo WhatsApp (e pelo e-mail aberto à mão), formal como as outras mensagens ao cliente
 * ("Prezados,": quem recebe é a empresa cliente). Leva o que está sendo cobrado, o valor, o vencimento, como pagar (a
 * linha digitável do boleto; sem boleto, a chave PIX da empresa) e quem cobra. Antes ia só "Prezado(a) {cliente},
 * lembramos que há uma pendência financeira... Entre em contato para regularização." (Varredura EML-09).
 */
export function mensagemCobranca(d: {
  cliente: string; descricao: string; valor: string; vencimento: string;
  linhaDigitavel?: string | null; pix?: string | null; empresa?: string | null; vencida?: boolean;
  /** O Pix do próprio boleto ("copia e cola"), quando o banco devolveu */
  pixBoleto?: string | null;
  /** O link do boleto em aberto, para quando o banco não devolveu a linha digitável (com boleto, a chave PIX não daria baixa nele) */
  linkBoleto?: string | null;
}): string {
  const situacao = d.vencida ? `venceu em ${d.vencimento} e está em aberto` : `vence em ${d.vencimento}`;
  const linhas = [
    saudacao(),
    "",
    `A cobrança de ${d.descricao.trim()}, no valor de ${d.valor}, ${situacao}.`,
  ];
  const linha = d.linhaDigitavel?.trim();
  const pix = d.pix?.trim();
  const pixBoleto = d.pixBoleto?.trim();
  if (linha) {
    linhas.push("", `Linha digitável do boleto: ${linha}`);
    if (pixBoleto) linhas.push("", `Ou pague por Pix (copia e cola): ${pixBoleto}`);
  } else if (d.linkBoleto) linhas.push("", `Boleto: ${d.linkBoleto}`);
  else if (pix) linhas.push("", `Chave PIX: ${pix}`);
  linhas.push("", "Se o pagamento já foi feito, desconsidere esta mensagem.");
  const empresa = d.empresa?.trim();
  if (empresa) linhas.push("", empresa);
  return linhas.join("\n");
}
