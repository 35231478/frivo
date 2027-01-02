/** O valor em reais por extenso, como vai no orçamento: "Cinco mil e cem reais." Regra pura. */
const ATE_19 = "zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove".split(" ");
const DEZENAS = "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa".split(" ");
const CENTENAS = "cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos".split(" ");

function ate999(n: number): string {
  if (n === 100) return "cem";
  const partes: string[] = [];
  if (n >= 100) { partes.push(CENTENAS[Math.floor(n / 100) - 1]); n %= 100; }
  if (n >= 20) { partes.push(DEZENAS[Math.floor(n / 10) - 2]); n %= 10; }
  if (n) partes.push(ATE_19[n]);
  return partes.join(" e ");
}

function inteiro(n: number): string {
  if (!n) return ATE_19[0];
  const blocos: { texto: string; valor: number }[] = [];
  const grande = (valor: number, um: string, varios: string) => { if (valor) blocos.push({ texto: `${ate999(valor)} ${valor === 1 ? um : varios}`, valor }); };
  grande(Math.floor(n / 1e9), "bilhão", "bilhões");
  grande(Math.floor(n / 1e6) % 1000, "milhão", "milhões");
  const mil = Math.floor(n / 1000) % 1000, resto = n % 1000;
  if (mil) blocos.push({ texto: mil === 1 ? "mil" : `${ate999(mil)} mil`, valor: mil });
  if (resto) blocos.push({ texto: ate999(resto), valor: resto });
  const ultimo = blocos[blocos.length - 1].valor;
  return blocos.map((b, i) => (i === 0 ? b.texto : `${i === blocos.length - 1 && (ultimo <= 100 || ultimo % 100 === 0) ? " e " : ", "}${b.texto}`)).join("");
}

export function valorPorExtenso(valor: number): string {
  const centavosTodos = Math.round(Math.abs(Number(valor) || 0) * 100), reais = Math.floor(centavosTodos / 100), centavos = centavosTodos % 100;
  const partes: string[] = [];
  if (reais || !centavos) partes.push(`${inteiro(reais)}${reais >= 1e6 && reais % 1e6 === 0 ? " de" : ""} ${reais === 1 ? "real" : "reais"}`);
  if (centavos) partes.push(`${ate999(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`);
  const texto = partes.join(" e ");
  return `${texto[0].toLocaleUpperCase("pt-BR")}${texto.slice(1)}.`;
}
