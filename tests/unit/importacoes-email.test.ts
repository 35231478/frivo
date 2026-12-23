/**
 * IMPORTAÇÕES › e-mail de entrada — as regras puras: a configuração (desligado sem as três variáveis), o endereço
 * sorteado, os cabeçalhos, o remetente autorizado (subdomínio não vale), a assinatura do webhook (conferida contra a
 * biblioteca de referência do Standard Webhooks, a mesma que o SDK do Resend usa) e os anexos que entram.
 */
import { describe, expect, it } from "vitest";
import { Webhook } from "standardwebhooks";
import {
  anexosParaFila, assinaturaDoWebhookValida, caixaDoDestino, configRecebimento, enderecoDoCabecalho, enderecoValido, listaDeRemetentes,
  novoEndereco, remetenteAutorizado, remetenteNormalizado,
} from "@/lib/importacoes/email";

const SEGREDO = `whsec_${Buffer.from("segredo-ficticio-de-teste-0123456789").toString("base64")}`;

describe("e-mail de entrada: regras puras", () => {
  it("fica desligado sem o domínio, a chave e o segredo", () => {
    const tudo = { RESEND_RECEBIMENTO_DOMINIO: " Entrada.Exemplo.com.br ", RESEND_RECEBIMENTO_CHAVE: "re_x", RESEND_RECEBIMENTO_SEGREDO: SEGREDO };
    expect(configRecebimento(tudo)).toEqual({ dominio: "entrada.exemplo.com.br", chave: "re_x", segredo: SEGREDO });
    expect(configRecebimento({ ...tudo, RESEND_RECEBIMENTO_DOMINIO: "" })).toBeNull();
    expect(configRecebimento({ ...tudo, RESEND_RECEBIMENTO_CHAVE: undefined })).toBeNull();
    expect(configRecebimento({ ...tudo, RESEND_RECEBIMENTO_SEGREDO: " " })).toBeNull();
    expect(configRecebimento({ ...tudo, RESEND_RECEBIMENTO_DOMINIO: "sem-ponto" })).toBeNull();
    expect(configRecebimento({})).toBeNull();
  });

  it("o endereço sorteado e os cabeçalhos", () => {
    const e = novoEndereco();
    expect(enderecoValido(e)).toBe(true);
    expect(novoEndereco(new Uint8Array(10))).toBe("notas-aaaaaaaaaa");
    expect(new Set(Array.from({ length: 50 }, () => novoEndereco())).size).toBe(50);
    expect(enderecoDoCabecalho("Ana Souza <Ana@Contabil.COM.br>")).toBe("ana@contabil.com.br");
    expect(enderecoDoCabecalho("ana@contabil.com.br")).toBe("ana@contabil.com.br");
    expect(enderecoDoCabecalho("sem endereço")).toBeNull();
    expect(enderecoDoCabecalho(null)).toBeNull();
    const dom = "entrada.exemplo.com.br";
    expect(caixaDoDestino(["outra@exemplo.com", `Frivo <notas-abcdefgh23@${dom}>`], dom)).toBe("notas-abcdefgh23");
    expect(caixaDoDestino([`notas-abcdefgh23+junho@${dom}`], dom)).toBe("notas-abcdefgh23");
    expect(caixaDoDestino([`notas-abcdefgh23@outro.com.br`], dom)).toBeNull();
    expect(caixaDoDestino([`admin@${dom}`, `notas-curto@${dom}`], dom)).toBeNull();
  });

  it("remetentes: e-mail inteiro ou @domínio; o subdomínio e o domínio parecido não valem", () => {
    expect(remetenteNormalizado(" @Contabil.com.br ")).toBe("@contabil.com.br");
    expect(remetenteNormalizado("Ana@Contabil.com.br")).toBe("ana@contabil.com.br");
    expect(remetenteNormalizado("contabil.com.br")).toBeNull();
    expect(listaDeRemetentes(["ana@contabil.com.br", "", "ANA@contabil.com.br", "@fornecedor.com.br", "qualquer coisa"]))
      .toEqual({ lista: ["ana@contabil.com.br", "@fornecedor.com.br"], invalidos: ["qualquer coisa"] });
    const lista = ["ana@contabil.com.br", "@fornecedor.com.br"];
    expect(remetenteAutorizado("ana@contabil.com.br", lista)).toBe(true);
    expect(remetenteAutorizado("bia@contabil.com.br", lista)).toBe(false);
    expect(remetenteAutorizado("qualquer@fornecedor.com.br", lista)).toBe(true);
    expect(remetenteAutorizado("x@sub.fornecedor.com.br", lista)).toBe(false);
    expect(remetenteAutorizado("x@fornecedor.com.br.golpe.com", lista)).toBe(false);
    expect(remetenteAutorizado(null, lista)).toBe(false);
  });

  it("a assinatura confere com a da biblioteca de referência; corpo trocado, segredo errado e aviso velho não", () => {
    const corpo = JSON.stringify({ type: "email.received", data: { email_id: "em_1" } });
    const agora = new Date();
    const ts = Math.floor(agora.getTime() / 1000);
    const assinatura = new Webhook(SEGREDO).sign("msg_1", agora, corpo);
    const c = { id: "msg_1", timestamp: String(ts), assinatura: `v1,naovale ${assinatura}` };
    expect(assinaturaDoWebhookValida(corpo, c, SEGREDO, ts)).toBe(true);
    expect(assinaturaDoWebhookValida(corpo.replace("em_1", "em_2"), c, SEGREDO, ts)).toBe(false);
    expect(assinaturaDoWebhookValida(corpo, { ...c, id: "msg_2" }, SEGREDO, ts)).toBe(false);
    expect(assinaturaDoWebhookValida(corpo, c, `whsec_${Buffer.from("outro").toString("base64")}`, ts)).toBe(false);
    expect(assinaturaDoWebhookValida(corpo, c, SEGREDO, ts + 6 * 60)).toBe(false);
    expect(assinaturaDoWebhookValida(corpo, { ...c, assinatura: null }, SEGREDO, ts)).toBe(false);
    expect(assinaturaDoWebhookValida(corpo, { ...c, assinatura: "v2," + assinatura.slice(3) }, SEGREDO, ts)).toBe(false);
  });

  it("anexos: só PDF, imagem e XML, até 10 MB, até 10; a imagem pequena colada no corpo fica de fora sem recusa", () => {
    const a = (id: string, content_type: string, size = 1000, o: Record<string, unknown> = {}) => ({ id, filename: `${id}.x`, content_type, size, ...o });
    const r = anexosParaFila([
      a("boleto", "application/pdf"), a("nota", "text/xml; charset=utf-8"), a("foto", "image/jpeg", 300_000, { content_disposition: "inline" }),
      a("logo", "image/png", 4_000, { content_disposition: "inline" }), a("planilha", "application/vnd.ms-excel"), a("programa", "application/x-msdownload"),
      a("grande", "application/pdf", 11 * 1024 * 1024),
    ]);
    expect(r.aceitos.map((x) => x.id)).toEqual(["boleto", "nota", "foto"]);
    expect(r.recusados).toEqual([
      { nome: "planilha.x", motivo: "tipo de arquivo não aceito" }, { nome: "programa.x", motivo: "tipo de arquivo não aceito" },
      { nome: "grande.x", motivo: "maior que 10 MB" },
    ]);
    const muitos = anexosParaFila(Array.from({ length: 12 }, (_, i) => a(`d${i}`, "application/pdf")));
    expect(muitos.aceitos).toHaveLength(10);
    expect(muitos.recusados.map((x) => x.motivo)).toEqual(["mais de 10 anexos", "mais de 10 anexos"]);
  });
});
