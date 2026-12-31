import { describe, expect, it } from "vitest";
import { condicaoDaFala } from "@/lib/ia/condicao-da-fala";
import { falaPede } from "@/lib/ia/falhas";

/** A regra que lê o parcelamento, o vencimento e a forma de pagamento nas palavras da pessoa. Hoje: 15/12/2026 */
const HOJE = "2026-12-15", D30 = "2027-01-14";
const ler = (...falas: string[]) => condicaoDaFala(falas, HOJE, (x) => falaPede("preparar_fechamento_os", x));
const UTEIS = "Prazo em dias úteis não é calculado. Confira o vencimento.";
const PROPRIO = "Entrada com valor próprio não cabe no cartão, que divide em partes iguais. Divida na tela da conta.";
/** Só o que foi lido, sem os avisos vazios */
const lido = (fala: string) => { const { avisos, ...r } = ler(`fecha a os 201 ${fala}`); return avisos.length ? { ...r, avisos } : r; };

describe("a condição de pagamento dita na frase", () => {
  it.each([
    ["em 3x no pix", { parcelas: 3, forma: "PIX" }],
    ["e fatura em três vezes no Pix", { parcelas: 3, forma: "PIX" }],
    ["fatura 3 x no cartão", { parcelas: 3, forma: "CARTAO" }],
    ["fatura 2x boleto", { parcelas: 2, forma: "BOLETO" }],
    ["fatura em 4 parcelas", { parcelas: 4 }],
    ["parcela em duas vezes", { parcelas: 2 }],
    ["parcela em 5 e manda o relatório", { parcelas: 5 }],
    ["divide o valor em 3, no pix", { parcelas: 3, forma: "PIX" }],
    ["fatura em 3 boletos", { parcelas: 3, forma: "BOLETO" }],
    ["fatura em 6 veses sem juros", { parcelas: 6 }],
    ["fatura em 3x a cada 30 dias", { parcelas: 3 }],
    ["cobra em tres vez no pix", { parcelas: 3, forma: "PIX" }],
    ["fatura em 3 no cartao", { parcelas: 3, forma: "CARTAO" }],
    ["e emite três boletos", { parcelas: 3, forma: "BOLETO" }],
    ["fatura em 3x sem entrada no boleto", { parcelas: 3, forma: "BOLETO" }],
    ["sem entrada em 3x", { parcelas: 3 }],
    ["cobra 1.200 em 3x", { parcelas: 3 }],
    ["fatura em até 3x", { parcelas: 3 }],
    ["usei 2 m de tubo, em 3x no pix", { parcelas: 3, forma: "PIX" }],
    ["com garantia de 3 meses e fatura em 3x", { parcelas: 3 }],
  ])("parcelas: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  it.each([
    ["com entrada e mais duas", { parcelas: 3, comecaHoje: true }],
    ["entrada + 2x no boleto", { parcelas: 3, comecaHoje: true, forma: "BOLETO" }],
    ["fatura com uma entrada e duas parcelas", { parcelas: 3, comecaHoje: true }],
    ["fatura, entrada e mais uma", { parcelas: 2, comecaHoje: true }],
    ["fatura 1+2 no pix", { parcelas: 3, comecaHoje: true, forma: "PIX" }],
    ["entrada e o resto em 4x", { parcelas: 5, comecaHoje: true }],
    ["fatura em 3x com entrada", { parcelas: 3, comecaHoje: true }],
    ["fatura com entrada e 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura entrada + 30/60", { parcelas: 3, comecaHoje: true }],
    ["fatura metade agora e metade em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura 50% agora e 50% em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura em três, com a primeira hoje", { parcelas: 3, comecaHoje: true }],
    ["fatura em 2x, metade agora e metade em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura à vista no dinheiro", { parcelas: 1, comecaHoje: true, forma: "DINHEIRO" }],
  ])("entrada e à vista: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  it.each([
    ["e manda o boleto para 30 dias", { vencimento: D30, forma: "BOLETO" }],
    ["boleto p/ 15 dias", { vencimento: "2026-12-30", forma: "BOLETO" }],
    ["fatura com trinta dias de prazo", { vencimento: D30 }],
    ["fatura com 28 dias", { vencimento: "2027-01-12" }],
    ["fatura 30/60/90", { parcelas: 3, vencimento: D30 }],
    ["fatura trinta sessenta e noventa no boleto", { parcelas: 3, vencimento: D30, forma: "BOLETO" }],
    ["fatura em 30 e 60 dias", { parcelas: 2, vencimento: D30 }],
    ["fatura em 2x, a primeira para 15 dias", { parcelas: 2, vencimento: "2026-12-30" }],
    ["fatura pra 30 ddl", { vencimento: D30 }],
    ["fatura, o cliente tem 30 dias pra pagar", { vencimento: D30 }],
    ["fatura com 45 dias, manutenção preventiva em 90 dias", { vencimento: "2027-01-29" }],
    ["preventiva feita, 30 dias pra vencer o boleto", { vencimento: D30, forma: "BOLETO" }],
    ["fatura com primeira parcela em 10 dias, 3x", { parcelas: 3, vencimento: "2026-12-25" }],
    ["fatura à vista com 10 dias", { parcelas: 1, vencimento: "2026-12-25" }],
  ])("prazo em dias: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  it.each([
    "e fatura", "com 2x filtro g4", "usei 3 x tubo de cobre", "usei 1 filtro 600 x 600 e fatura", "usei um filtro 20x20x5", "nova visita em 90 dias", "e fatura, volto em 15 dias",
    "a garantia é de 90 dias", "a máquina parou 3 vezes", "limpei a entrada de ar e mais 2 filtros", "fatura para o dia 10/12", "e fatura a 201 e 202", "usei capacitor 35/45",
    "a máquina ficou 5 dias parada", "fatura e manda o relatório sem boleto", "fiz a transferência do equipamento", "fatura, não manda boleto", "troquei o cartão de memória", "de uma vez", "usei 3x capacitor 35 e fatura", "fatura e manda o relatório em 5 dias", "filtro 30/60 trocado, fatura",
  ])("não é condição de pagamento: %s", (fala) => expect(lido(fala)).toEqual({}));

  it.each([
    ["fatura em 2x ou 3x", { avisos: ["A frase traz mais de um parcelamento. Escolha um."] }],
    ["fatura no pix ou boleto", { forma: null, avisos: ["A frase traz mais de uma forma de pagamento. Escolha uma."] }],
    ["entrada no pix e mais duas no boleto", { parcelas: 3, comecaHoje: true, forma: null, avisos: ["A frase traz mais de uma forma de pagamento. Escolha uma."] }],
    ["fatura entrada no pix de 300 e o resto em 2x no pix", { forma: "PIX", avisos: ["Entrada com valor próprio não cabe no cartão, que divide em partes iguais. Divida na tela da conta."] }],
    ["fatura em 3x e a 202 à vista", { avisos: ["A frase traz mais de um parcelamento. Escolha um."] }],
    ["entrada de 500 e mais duas no pix", { forma: "PIX", avisos: ["Entrada com valor próprio não cabe no cartão, que divide em partes iguais. Divida na tela da conta."] }],
    ["fatura com 30% de entrada e mais duas", { avisos: ["Entrada com valor próprio não cabe no cartão, que divide em partes iguais. Divida na tela da conta."] }],
    ["fatura 15/30/45", { avisos: ["Prazo de 15/30/45 dias não cabe no cartão, que divide por mês. Divida na tela da conta."] }],
    ["fatura em 4x a cada 15 dias", { avisos: ["O cartão divide por mês. Para outro intervalo, divida na tela da conta."] }],
    ["fatura em 60x", { avisos: ["O parcelamento vai até 48x."] }],
  ])("na dúvida, ou se não cabe, fica no padrão com aviso: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  /** A frase inteira: aqui o que vem colado ao número da OS importa */
  it.each([
    ["fecha a os 1, 3x no pix", { parcelas: 3, forma: "PIX" }],
    ["fecha a os 201, 2x no boleto", { parcelas: 2, forma: "BOLETO" }],
    ["fecha a 201, 3 vezes no cartão", { parcelas: 3, forma: "CARTAO" }],
    ["fecha a os 201 3x no pix", { parcelas: 3, forma: "PIX" }],
    ["fecha a os 1, 30/60 no boleto", { parcelas: 2, vencimento: D30, forma: "BOLETO" }],
    ["fecha a os 1, 30/60/90", { parcelas: 3, vencimento: D30 }],
    ["fecha a os 201, 30/60 trocado", {}],
    ["fecha a os 201, filtro 20, 30/60", {}],
    ["fecha a os 201, usei 1,5 m de tubo e fatura no pix", { forma: "PIX" }],
    ["fecha a os 201, filtro 20, 20x5 e fatura", {}],
  ])("depois do número da OS: %s", (fala, certo) => expect(ler(fala)).toEqual({ ...certo, avisos: [] }));

  it.each([
    ["fatura em 2x, entrada e 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura em duas parcelas, entrada e 30 dias no pix", { parcelas: 2, comecaHoje: true, forma: "PIX" }],
    ["fatura em 3x, entrada hoje", { parcelas: 3, comecaHoje: true }],
    ["fatura em 3x a partir de hoje", { parcelas: 3, comecaHoje: true }],
    ["fatura em 3x começando hoje", { parcelas: 3, comecaHoje: true }],
    ["fatura em 3x, uma agora", { parcelas: 3, comecaHoje: true }],
    ["fatura em 2x: hoje e em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura metade na entrega e metade em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura 50% de entrada e 50% em 30 dias", { parcelas: 2, comecaHoje: true }],
    ["fatura em 3x de R$ 200,00", { parcelas: 3 }],
    ["fatura em 3x com entrada e o resto no boleto", { parcelas: 3, comecaHoje: true, forma: "BOLETO" }],
    // O serviço que começou hoje e a entrada de ar do aparelho não são pagamento
    ["comecei hoje, fatura em 3x", { parcelas: 3 }],
    ["voltei hoje e em 30 dias volto, fatura em 2x", { parcelas: 2 }],
    ["limpei a entrada de ar e fatura em 3x", { parcelas: 3 }],
    ["limpei a entrada e a saída, fatura em 3x para 30 dias", { parcelas: 3, vencimento: D30 }],
    ["fatura em 3x, a primeira para 30 dias, volto hoje", { parcelas: 3, vencimento: D30 }],
  ])("quando vence a primeira: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  it.each([
    ["boleto para 5 dias úteis", { forma: "BOLETO", avisos: [UTEIS] }],
    ["fatura para 10 dias uteis", { avisos: [UTEIS] }],
    ["fatura com entrada de 50% e o resto em 2x", { avisos: [PROPRIO] }],
  ])("não vira outra conta em silêncio: %s", (fala, certo) => expect(lido(fala)).toEqual(certo));

  it("a negada não conta: sem boleto, no pix", () => expect(lido("fatura sem boleto, no pix")).toEqual({ forma: "PIX" }));

  it("vale até a frase que pediu o fechamento, e a mais nova manda", () => {
    expect(ler("OS-203", "fecha a os da escola em 3x no pix")).toEqual({ parcelas: 3, forma: "PIX", avisos: [] });
    expect(ler("melhor em 5x", "fecha a 201 em 3x no pix")).toEqual({ parcelas: 5, forma: "PIX", avisos: [] });
    expect(ler("no boleto", "fecha a 201 em 3x no pix")).toEqual({ parcelas: 3, forma: "BOLETO", avisos: [] });
    // O pedido anterior era de outra OS
    expect(ler("fecha a 202 e fatura", "fecha a 201 em 3x no pix")).toEqual({ avisos: [] });
    expect(ler("quanto falta receber em 3x")).toEqual({ avisos: [] });
  });
});
