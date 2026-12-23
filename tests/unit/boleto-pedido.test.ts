/**
 * O pedido de boleto ao Inter, regra pura (lib/financeiro/boleto-pedido): quando procurar, quando repetir, quando
 * nunca pedir outro, o que cada resposta do banco quer dizer e o que a busca encontrou.
 */
import { describe, expect, it } from "vitest";
import {
  depoisDaBuscaVazia, doPedido, lerBusca, noHorarioComercial, passadaDaRotina, pedidoNaTela, proximaProcura, proximaTentativa, tipoDaResposta, PRAZO_REPETIR_MS,
} from "@/lib/financeiro/boleto-pedido";
import { chaveDiaBR, horaBR } from "@/lib/fuso";

/** Hora de Brasília em 02/02/2027 (ou no dia dado) */
const h = (hora: string, dia = "2027-02-02") => new Date(`${dia}T${hora}:00-03:00`);
const ver = (d: Date) => `${chaveDiaBR(d)} ${horaBR(d)}`;

describe("quando procurar", () => {
  it("a primeira busca cai sempre dentro do prazo em que o banco não repete, em qualquer minuto do dia", () => {
    for (let m = 6 * 60; m < 23 * 60; m++) {
      for (const s of [0, 1, 59]) {
        const t0 = new Date(h("00:00").getTime() + m * 60_000 + s * 1000);
        const espera = proximaProcura(t0, t0).getTime() - t0.getTime();
        expect(espera).toBeGreaterThanOrEqual(10 * 60_000);
        expect(espera).toBeLessThan(25 * 60_000);
        expect(depoisDaBuscaVazia(t0, new Date(t0.getTime() + espera), "ROTINA", true)).toBe("REPETIR");
      }
    }
    expect(PRAZO_REPETIR_MS).toBeLessThan(30 * 60_000);
  });
  it("depois, 1 h, 3 h e a manhã seguinte às 8h", () => {
    const t0 = h("08:20");
    expect(ver(proximaProcura(t0, h("08:30")))).toBe("2027-02-02 09:30");
    expect(ver(proximaProcura(t0, h("09:30")))).toBe("2027-02-02 11:30");
    expect(ver(proximaProcura(t0, h("11:30")))).toBe("2027-02-03 08:00");
  });
  it("a rotina não roda de madrugada: fica para as 6h", () => {
    expect(ver(passadaDaRotina(h("23:52")))).toBe("2027-02-03 06:00");
    expect(ver(passadaDaRotina(h("08:15")))).toBe("2027-02-02 08:15");
  });
});

describe("busca vazia: repetir, pedir outro ou só esperar", () => {
  const t0 = h("08:20");
  it("dentro do prazo repete com os mesmos dados; conta que mudou, não", () => {
    expect(depoisDaBuscaVazia(t0, h("08:45"), "ROTINA", true)).toBe("REPETIR");
    expect(depoisDaBuscaVazia(t0, h("08:45"), "ROTINA", false)).toBe("ESPERAR");
    expect(depoisDaBuscaVazia(t0, h("08:22"), "CLIQUE", true)).toBe("ESPERAR");
  });
  it("passado o prazo, a rotina nunca pede outro no mesmo dia", () => {
    for (const hora of ["08:48", "09:30", "11:30", "15:00", "20:00", "23:45"]) expect(depoisDaBuscaVazia(t0, h(hora), "ROTINA", true), hora).toBe("ESPERAR");
  });
  it("o clique só pede outro depois das 3 h; a rotina, na manhã seguinte a partir das 8h", () => {
    expect(depoisDaBuscaVazia(t0, h("11:19"), "CLIQUE", true)).toBe("ESPERAR");
    expect(depoisDaBuscaVazia(t0, h("11:20"), "CLIQUE", true)).toBe("PEDIR");
    expect(depoisDaBuscaVazia(t0, h("06:00", "2027-02-03"), "ROTINA", true)).toBe("ESPERAR");
    expect(depoisDaBuscaVazia(t0, h("08:00", "2027-02-03"), "ROTINA", true)).toBe("PEDIR");
  });
  it("pedido no fim da noite: a virada do dia sozinha não libera outro", () => {
    expect(depoisDaBuscaVazia(h("23:50"), h("00:40", "2027-02-03"), "ROTINA", true)).toBe("ESPERAR");
  });
});

describe("falha passageira: 15 min, 1 h e 3 h, em horário comercial", () => {
  it("três tentativas contadas da primeira falha e para", () => {
    const f = h("09:00");
    expect(ver(proximaTentativa(f, 1, f)!)).toBe("2027-02-02 09:15");
    expect(ver(proximaTentativa(f, 2, h("09:15"))!)).toBe("2027-02-02 10:00");
    expect(ver(proximaTentativa(f, 3, h("10:00"))!)).toBe("2027-02-02 12:00");
    expect(proximaTentativa(f, 4, h("12:00"))).toBeNull();
  });
  it("fora das 8h às 18h fica para as 8h", () => {
    expect(ver(proximaTentativa(h("17:50"), 1, h("17:50"))!)).toBe("2027-02-03 08:00");
    expect(ver(noHorarioComercial(h("06:30")))).toBe("2027-02-02 08:00");
  });
});

describe("a resposta do banco", () => {
  it("na dúvida, procura: só recusa clara e limite de chamadas dizem que o boleto não existe", () => {
    expect([500, 502, 503, 504, 408, 409, 200, 302].map(tipoDaResposta)).toEqual(Array(8).fill("SEM_CERTEZA"));
    expect(tipoDaResposta(429)).toBe("PASSAGEIRA");
    expect(tipoDaResposta(400)).toBe("RECUSA");
    expect(tipoDaResposta(401)).toBe("CONEXAO");
  });
});

describe("o que a busca encontrou", () => {
  const enviado = { seuNumero: "939", valorNominal: 700, dataVencimento: "2027-02-10", pagador: { cpfCnpj: "11.222.333/0001-81" } };
  const item = (codigoSolicitacao: string, o: Record<string, unknown> = {}) => ({ cobranca: { codigoSolicitacao, seuNumero: "939", valorNominal: 700, situacao: "A_RECEBER", pagador: { cpfCnpj: "11222333000181" }, ...o } });
  const achar = (cobrancas: unknown[], ignorar?: Set<string>) => doPedido(lerBusca({ totalElementos: cobrancas.length, cobrancas })!.cobrancas, enviado, ignorar).map((c) => c.codigo);
  it("mesmo número, valor e documento; cancelado, expirado e o que falhou no banco ficam de fora", () => {
    expect(achar([item("a"), item("b", { situacao: "CANCELADO" }), item("c", { situacao: "EXPIRADO" }), item("d", { situacao: "FALHA_EMISSAO" })])).toEqual(["a"]);
    expect(achar([item("a", { valorNominal: 700.5 }), item("b", { seuNumero: "9391" }), item("c", { pagador: { cpfCnpj: "00000000000191" } })])).toEqual([]);
    expect(achar([item("a", { situacao: "EM_PROCESSAMENTO" }), item("b", { situacao: "RECEBIDO" })])).toEqual(["a", "b"]);
  });
  it("o código de outra conta (ou do boleto antigo) não conta; repetido conta uma vez", () => {
    expect(achar([item("velho"), item("a"), item("a")], new Set(["velho"]))).toEqual(["a"]);
  });
  it("campo que o banco não mandou conta como igual; item sem o envelope também é lido", () => {
    expect(achar([{ codigoSolicitacao: "a", situacao: "A_RECEBER" }])).toEqual(["a"]);
  });
  it("resposta que não dá para confiar nunca vira \"nada encontrado\"", () => {
    for (const j of [null, "", {}, { cobrancas: null }, { totalElementos: 2, cobrancas: [] }, { cobrancas: [{ cobranca: {} }] }]) expect(lerBusca(j)).toBeNull();
    expect(lerBusca({ totalElementos: 0, cobrancas: [] })).toEqual({ cobrancas: [], paginas: 1 });
  });
});

describe("na tela", () => {
  const agora = h("09:00");
  it("sem pedido (toda conta de quem tem a chave desligada), nada aparece", () => {
    expect(pedidoNaTela({}, agora)).toBeNull();
    expect(pedidoNaTela({ boletoPedidoSituacao: null, boletoStatus: "EMITIDO" }, agora)).toBeNull();
  });
  it("nova tentativa com a hora; a confirmar avisa só depois das 3 h", () => {
    expect(pedidoNaTela({ boletoPedidoSituacao: "NOVA_TENTATIVA", boletoPedidoProxima: h("09:15") }, agora)?.rotulo).toBe("Nova tentativa às 09:15");
    expect(pedidoNaTela({ boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoEm: h("08:20"), boletoPedidoProxima: h("09:30") }, agora)).toMatchObject({ rotulo: "A confirmar no banco", atencao: false, botao: "PROCURAR" });
    expect(pedidoNaTela({ boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoEm: h("05:59") }, agora)).toMatchObject({ atencao: true, botao: "EMITIR" });
  });
  it("quem segurava o pedido caiu: volta a A confirmar", () => {
    expect(pedidoNaTela({ boletoPedidoSituacao: "ENVIANDO", boletoPedidoAte: h("08:59") }, agora)?.situacao).toBe("A_CONFIRMAR");
    expect(pedidoNaTela({ boletoPedidoSituacao: "ENVIANDO", boletoPedidoAte: h("09:01") }, agora)?.situacao).toBe("ENVIANDO");
  });
  it("sem boleto no banco, o selo some na conta recebida ou já com boleto; em dúvida, continua", () => {
    for (const s of ["FILA", "NOVA_TENTATIVA", "FALHOU", "RECUSADO"]) {
      expect(pedidoNaTela({ boletoPedidoSituacao: s, status: "ATRASADO" }, agora)).not.toBeNull();
      expect(pedidoNaTela({ boletoPedidoSituacao: s, status: "RECEBIDO" }, agora)).toBeNull();
      expect(pedidoNaTela({ boletoPedidoSituacao: s, status: "A_RECEBER", boletoStatus: "EMITIDO" }, agora)).toBeNull();
    }
    expect(pedidoNaTela({ boletoPedidoSituacao: "A_CONFIRMAR", status: "RECEBIDO", boletoPedidoEm: h("05:00") }, agora)).toMatchObject({ atencao: true, botao: "PROCURAR" });
  });
  it("frases impessoais e curtas", () => {
    for (const s of ["ENVIANDO", "A_CONFIRMAR", "DOIS", "DIVERGE", "FILA", "NOVA_TENTATIVA", "FALHOU", "RECUSADO"]) {
      const p = pedidoNaTela({ boletoPedidoSituacao: s, boletoStatus: s === "DIVERGE" ? "EMITIDO" : null, boletoPedidoEm: h("05:00") }, agora)!;
      expect(`${p.rotulo} ${p.texto}`).not.toMatch(/você|!|por favor|com sucesso/i);
      for (const f of p.texto.split(/(?<=\.)\s/)) expect(f.split(/\s+/).length, f).toBeLessThanOrEqual(25);
    }
  });
});
