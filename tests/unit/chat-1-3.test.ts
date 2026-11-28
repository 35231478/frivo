/**
 * CHAT-1.3 — o nome e a imagem da conversa do técnico com o escritório: as regras puras, o push e o service worker.
 *  - padrão: exatamente como antes ("Escritório", "· escritório", "Escreva para o escritório", "Mensagem nova · …");
 *  - personalizado: o nome no cabeçalho, no balão, no campo e no título do push; a imagem no ícone do push;
 *  - o nome até 30 caracteres; a imagem só JPG/PNG/WEBP pequena; o service worker só aceita o ícone da conversa.
 */
import { describe, expect, it } from "vitest";
import {
  identidadeSchema, IDENTIDADE_PADRAO, IMAGEM_CONVERSA_MAX, nomeDaConversa, NOME_CONVERSA_MAX, placeholderDaConversa, rotuloEscritorio, urlImagemConversa,
} from "@/lib/chat/identidade";
import { recorteQuadrado } from "@/lib/chat/imagem-conversa-cliente";
import { msgComentario } from "@/lib/push/tipos";
import { iconeSeguro, lerPush } from "@/lib/push/sw";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("o nome", () => {
  it("vazio, só espaços ou \"Escritório\": o padrão; o resto, personalizado (espaços sobrando não contam)", () => {
    expect(nomeDaConversa(null)).toEqual({ nome: "Escritório", personalizado: false });
    expect(nomeDaConversa("   ")).toEqual({ nome: "Escritório", personalizado: false });
    expect(nomeDaConversa("Escritório")).toEqual({ nome: "Escritório", personalizado: false });
    expect(nomeDaConversa("  Central   Clima Total ")).toEqual({ nome: "Central Clima Total", personalizado: true });
  });
  it("padrão: os textos de sempre; personalizado: o nome no campo e no balão", () => {
    expect(placeholderDaConversa(IDENTIDADE_PADRAO)).toBe("Escreva para o escritório");
    expect(rotuloEscritorio(IDENTIDADE_PADRAO)).toBe("escritório");
    const c = { nome: "Central Clima Total", personalizado: true };
    expect(placeholderDaConversa(c)).toBe("Escreva para Central Clima Total");
    expect(rotuloEscritorio(c)).toBe("Central Clima Total");
  });
  it("o que Configurações envia: até 30 caracteres; vazio vale (volta ao padrão); a imagem é JPG/PNG/WEBP pequena", () => {
    expect(identidadeSchema.safeParse({ nome: "x".repeat(NOME_CONVERSA_MAX) }).success).toBe(true);
    const longo = identidadeSchema.safeParse({ nome: "x".repeat(NOME_CONVERSA_MAX + 1) });
    expect(longo.success).toBe(false);
    expect(longo.error!.issues[0].message).toBe("O nome da conversa tem no máximo 30 caracteres.");
    expect(identidadeSchema.parse({ nome: "  " })).toEqual({ nome: "" });
    expect(identidadeSchema.safeParse({ nome: "", imagem: PNG }).success).toBe(true);
    expect(identidadeSchema.safeParse({ nome: "", imagem: null }).success).toBe(true);
    expect(identidadeSchema.safeParse({ nome: "", imagem: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(identidadeSchema.safeParse({ nome: "", imagem: `data:image/png;base64,${"A".repeat(IMAGEM_CONVERSA_MAX)}` }).success).toBe(false);
    expect(identidadeSchema.safeParse({ nome: "", extra: 1 }).success).toBe(false);
  });
});

describe("a imagem", () => {
  it("o recorte: o quadrado do centro, reduzido a até 256 px (pequena não cresce)", () => {
    expect(recorteQuadrado(1200, 800)).toEqual({ sx: 200, sy: 0, lado: 800, saida: 256 });
    expect(recorteQuadrado(600, 900)).toEqual({ sx: 0, sy: 150, lado: 600, saida: 256 });
    expect(recorteQuadrado(100, 100)).toEqual({ sx: 0, sy: 0, lado: 100, saida: 100 });
  });
  it("o endereço: público, por empresa, com a versão", () => {
    expect(urlImagemConversa("emp_1", 1700000000000)).toBe("/api/publico/conversa-imagem/emp_1?v=1700000000000");
  });
});

describe("o push da mensagem do escritório para o técnico", () => {
  const base = { osNumero: "OS-4442", cliente: "Mercado Fictício", autor: "Ana Souza", texto: "Pode desobstruir." };
  const icone = "/api/publico/conversa-imagem/e1?v=17";
  it("padrão (sem configurar): exatamente como antes; a logo, se houver, no ícone", () => {
    expect(msgComentario(base, "/tecnico?ver=chat", "escritorio")).toEqual({
      titulo: "Mensagem nova · OS-4442 · Mercado Fictício", corpo: "Ana Souza: Pode desobstruir.", url: "/tecnico?ver=chat", tag: "conversa-escritorio", acao: "Abrir conversa",
    });
    expect(msgComentario(base, "/tecnico?ver=chat", "escritorio", { ...IDENTIDADE_PADRAO })).not.toHaveProperty("icone");
    expect(msgComentario(base, "/u", "escritorio", { ...IDENTIDADE_PADRAO, imagem: icone }).icone).toBe(icone);
    expect(msgComentario({ ...base, osNumero: null }, "/u", "escritorio", IDENTIDADE_PADRAO).titulo).toBe("Mensagem nova · Ana Souza");
  });
  it("personalizado: o nome no lugar de \"Mensagem nova\" (com e sem OS); quem respondeu continua no corpo", () => {
    const c = { nome: "Central Clima Total", personalizado: true, imagem: icone };
    expect(msgComentario(base, "/u", "escritorio", c)).toMatchObject({ titulo: "Central Clima Total · OS-4442 · Mercado Fictício", corpo: "Ana Souza: Pode desobstruir.", icone });
    expect(msgComentario({ ...base, osNumero: null }, "/u", "escritorio", c)).toMatchObject({ titulo: "Central Clima Total", corpo: "Ana Souza: Pode desobstruir." });
  });
  it("o service worker: usa o ícone da conversa; qualquer outro endereço vira o ícone do Frivo", () => {
    expect(lerPush(JSON.stringify({ titulo: "t", corpo: "c", url: "/u", tag: "x", icone })).opcoes.icon).toBe(icone);
    expect(lerPush(JSON.stringify({ titulo: "t", url: "/u" })).opcoes.icon).toBe("/icons/icon-192.png");
    for (const ruim of ["https://outro.site/x.png", "//outro.site/x.png", "/api/qualquer", "javascript:alert(1)", "/api/publico/conversa-imagem/e1", 3]) {
      expect(iconeSeguro(ruim)).toBe("/icons/icon-192.png");
    }
  });
});
