/**
 * Projetos / obras (O-5, o diário no envio) — o diário de obra na versão do cliente (regras puras) e as opções assinadas do link:
 * o que o cliente vê e o que nunca vê (observações do campo, observação da pausa, nomes de quem anotou), as anotações só
 * com a opção, o limite de fotos, o dia vazio omitido, os rótulos das pausas; a assinatura que não se forja. Dados
 * fictícios.
 *   npx vitest run tests/unit/projetos-diario-cliente
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DiarioCliente } from "@/components/projetos/diario-cliente";
import {
  caminhoFotoClienteDiario, diarioParaCliente, miniaturaFotoDiario, normalizarOpcoesDiario, textoEnvioDiario, type DiaDiario, type ItemDiario,
} from "@/lib/projetos/diario";
import { assinarOpcoesDiario, lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { caminhoPublicoRelatorio, envioRelatorioSchema } from "@/lib/projetos/relatorio";
import { caminhoPublicoMedicao, enviarMedicaoSchema } from "@/lib/projetos/medicao";

const ITEM = (extra: Partial<ItemDiario> = {}): ItemDiario => ({
  atividadeId: "a1", osId: "os1", osNumero: "OS-901", etapa: "Suportes", titulo: "Fixação dos suportes", pessoas: ["Rita Campos (fictícia)"],
  concluidaNoDia: true, emAndamento: false, feito: "12 suportes fixados.", quantidade: 12, unidade: "suportes",
  pausas: [{ inicio: "2027-01-05T12:00:00.000Z", fim: "2027-01-05T12:40:00.000Z", motivo: "Falta de energia (fictícia)", impedimento: true, observacao: "Quadro desligado pelo síndico Carlos", naoConcluida: false }],
  fotos: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `f${n}`, src: `/api/projetos/p1/diario/foto/f${n}` })),
  comentarios: [{ em: "2027-01-05T18:00:00.000Z", autor: "Rita Campos (fictícia)", texto: "Laje sem furação no eixo 3." }],
  ...extra,
});
const NOTA = { clima: "CHUVOSO" as const, visitaCliente: "Síndico vistoriou os suportes", observacao: "Concretagem adiada.", atualizadoPorNome: "Gabriela (fictícia)", atualizadoEm: "2027-01-05T20:00:00.000Z" };
const DIA = (extra: Partial<DiaDiario> = {}): DiaDiario => ({ dia: "2027-01-05", pessoas: ["Bruno Lima (fictício)", "Rita Campos (fictícia)"], nota: NOTA, itens: [ITEM()], ...extra });
const publica = (f: { id: string }) => `/obra/diario/foto/${f.id}?r=tok`;

describe("diarioParaCliente", () => {
  it("o dia: quem trabalhou, o que foi feito com a OS e a etapa, a quantidade, a pausa só com o motivo e as fotos pelo link do cliente", () => {
    const [d] = diarioParaCliente([DIA()], { anotacoes: false }, publica);
    expect(d).toEqual({
      dia: "2027-01-05", titulo: "Terça, 05/01/2027", pessoas: ["Bruno Lima (fictício)", "Rita Campos (fictícia)"], nota: null,
      itens: [{
        osNumero: "OS-901", etapa: "Suportes", titulo: "Fixação dos suportes", situacao: "Concluída", feito: "12 suportes fixados.", quantidade: 12, unidade: "suportes",
        pausas: [{ tipo: "IMPEDIMENTO", rotulo: "Impedimento", motivo: "Falta de energia (fictícia)" }],
        fotos: [1, 2, 3, 4].map((n) => ({ id: `f${n}`, src: `/obra/diario/foto/f${n}?r=tok` })),
      }],
    });
  });

  it("as observações do campo, a observação da pausa e quem anotou nunca aparecem", () => {
    const tudo = JSON.stringify(diarioParaCliente([DIA()], { anotacoes: true }, publica));
    expect(tudo).not.toMatch(/Laje sem furação|Quadro desligado|Carlos|Gabriela|comentarios|observacao":"Quadro|atualizadoPor/);
    // nem as datas da pausa (só o motivo)
    expect(tudo).not.toContain("2027-01-05T12:00");
  });

  it("a anotação do escritório só com a opção; sem quem anotou", () => {
    expect(diarioParaCliente([DIA()], { anotacoes: false }, publica)[0].nota).toBeNull();
    expect(diarioParaCliente([DIA()], { anotacoes: true }, publica)[0].nota).toEqual({ clima: "Chuvoso", visitaCliente: "Síndico vistoriou os suportes", observacao: "Concretagem adiada." });
  });

  it("até 4 fotos por atividade e dia", () => {
    const [d] = diarioParaCliente([DIA({ itens: [ITEM(), ITEM({ atividadeId: "a2", osNumero: "OS-902" })] })], { anotacoes: false }, publica);
    expect(d.itens.map((i) => i.fotos.length)).toEqual([4, 4]);
    expect(diarioParaCliente([DIA({ itens: [ITEM({ fotos: ITEM().fotos.slice(0, 2) })] })], { anotacoes: false }, publica)[0].itens[0].fotos).toHaveLength(2);
  });

  it("o dia que fica sem nada é omitido: só observação do campo, ou só a anotação sem a opção", () => {
    const soComentario = DIA({ dia: "2027-01-06", nota: null, pessoas: [], itens: [ITEM({ concluidaNoDia: false, emAndamento: false, feito: null, quantidade: null, pausas: [], fotos: [] })] });
    const soNota = DIA({ dia: "2027-01-07", pessoas: [], itens: [] });
    expect(diarioParaCliente([soNota, soComentario, DIA()], { anotacoes: false }, publica).map((d) => d.dia)).toEqual(["2027-01-05"]);
    expect(diarioParaCliente([soNota, soComentario, DIA()], { anotacoes: true }, publica).map((d) => d.dia)).toEqual(["2027-01-07", "2027-01-05"]);
    // A anotação vazia não segura o dia
    const notaVazia = DIA({ dia: "2027-01-08", pessoas: [], itens: [], nota: { ...NOTA, clima: null, visitaCliente: null, observacao: null } });
    expect(diarioParaCliente([notaVazia], { anotacoes: true }, publica)).toEqual([]);
  });

  it("os rótulos: Pausa, Impedimento e Não concluída; a atividade em andamento", () => {
    const p = (impedimento: boolean, naoConcluida: boolean) => ({ inicio: "2027-01-05T12:00:00.000Z", fim: null, motivo: "Motivo (fictício)", impedimento, observacao: null, naoConcluida });
    const [d] = diarioParaCliente([DIA({ itens: [ITEM({ concluidaNoDia: false, emAndamento: true, feito: null, quantidade: null, pausas: [p(false, false), p(true, false), p(false, true), p(true, true)] })] })], { anotacoes: false }, publica);
    expect(d.itens[0].pausas.map((x) => x.rotulo)).toEqual(["Pausa", "Impedimento", "Não concluída", "Não concluída"]);
    expect(d.itens[0].situacao).toBe("Em andamento");
  });

  it("o texto da trilha e as opções do envio (as anotações só com o diário)", () => {
    expect(textoEnvioDiario({ diario: true })).toBe("com o diário de obra");
    expect(textoEnvioDiario({ diario: true, anotacoes: true })).toBe("com o diário de obra e as anotações");
    expect(textoEnvioDiario({ diario: false, anotacoes: true })).toBeNull();
    expect(normalizarOpcoesDiario({ anotacoes: true })).toEqual({ diario: false, anotacoes: false });
    expect(envioRelatorioSchema.parse({ canal: "LINK", diario: true, anotacoes: true })).toMatchObject({ diario: true, anotacoes: true });
    expect(enviarMedicaoSchema.safeParse({ canal: "LINK", diario: "sim" }).success).toBe(false);
    expect(caminhoFotoClienteDiario("f1", { medicao: "tokm" }, "a.b")).toBe("/obra/diario/foto/f1?m=tokm&o=a.b");
    expect(caminhoPublicoRelatorio("tok", { de: "2027-01-01", ate: null }, "a.b")).toBe("/obra/relatorio/tok?de=2027-01-01&o=a.b");
    expect(caminhoPublicoMedicao("tok", "a.b")).toBe("/obra/medicao/tok?o=a.b");
    expect(caminhoPublicoMedicao("tok")).toBe("/obra/medicao/tok");
  });

  it("fotos fora do banco (b): a tela pede a miniatura da foto do diário; a imagem anexada à OS segue no endereço dela", () => {
    expect(miniaturaFotoDiario("/api/projetos/p1/diario/foto/f1")).toBe("/api/projetos/p1/diario/foto/f1?tam=mini");
    expect(miniaturaFotoDiario("/obra/diario/foto/f1?r=tok&o=a.b")).toBe("/obra/diario/foto/f1?r=tok&o=a.b&tam=mini");
    expect(miniaturaFotoDiario("/api/ordens/os1/anexos/ax1?inline=1")).toBe("/api/ordens/os1/anexos/ax1?inline=1");
    // A tela do cliente: a miniatura na imagem, a foto inteira no link
    const html = renderToStaticMarkup(createElement(DiarioCliente, { dias: diarioParaCliente([DIA()], { anotacoes: false }, publica) }));
    expect(html).toContain(`src="/obra/diario/foto/f1?r=tok&amp;tam=mini"`);
    expect(html).toContain(`href="/obra/diario/foto/f1?r=tok"`);
  });
});

describe("DiarioCliente (a página do link)", () => {
  it("o dia, a atividade, a pausa com o motivo e as miniaturas que abrem a foto; nada do que o cliente não vê", () => {
    const html = renderToStaticMarkup(createElement(DiarioCliente, { dias: diarioParaCliente([DIA()], { anotacoes: true }, publica) }));
    expect(html).toContain("Diário de obra");
    expect(html).toContain("Terça, 05/01/2027");
    expect(html).toContain("Impedimento: Falta de energia (fictícia)");
    expect(html).toContain("Clima:</span> Chuvoso");
    expect(html.match(/<a href="\/obra\/diario\/foto\/f\d\?r=tok"/g)).toHaveLength(4);
    expect(html).not.toMatch(/Laje sem furação|Quadro desligado|Gabriela/);
    expect(renderToStaticMarkup(createElement(DiarioCliente, { dias: [] }))).toContain("Nenhum registro no período.");
  });
});

describe("as opções assinadas do link", () => {
  afterEach(() => vi.unstubAllEnvs());
  const TOKEN = "tokenrelatorioficticio0001";

  it("válida: o diário, as anotações e o período voltam como foram assinados; sem o diário não há o que assinar", () => {
    const o = assinarOpcoesDiario({ diario: true, anotacoes: true, de: "2027-01-01", ate: "2027-01-31" }, TOKEN)!;
    expect(o).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
    expect(lerOpcoesDiario(o, TOKEN)).toEqual({ diario: true, anotacoes: true, de: "2027-01-01", ate: "2027-01-31" });
    expect(lerOpcoesDiario(assinarOpcoesDiario({ diario: true, anotacoes: false }, TOKEN), TOKEN)).toEqual({ diario: true, anotacoes: false, de: null, ate: null });
    expect(assinarOpcoesDiario({ diario: false, anotacoes: true }, TOKEN)).toBeNull();
    expect(lerOpcoesDiario(null, TOKEN)).toEqual({ diario: false, anotacoes: false, de: null, ate: null });
  });

  it("adulterada: o payload, a assinatura ou o token trocados desligam tudo", () => {
    const o = assinarOpcoesDiario({ diario: true, anotacoes: false, de: "2027-01-01", ate: "2027-01-31" }, TOKEN)!;
    const [payload, assinatura] = o.split(".");
    const desligado = { diario: false, anotacoes: false, de: null, ate: null };
    // Alarga o período no payload, mantendo a assinatura
    const largo = Buffer.from(JSON.stringify({ d: 1, a: 0, de: "2026-01-01", ate: "2027-12-31" })).toString("base64url");
    expect(lerOpcoesDiario(`${largo}.${assinatura}`, TOKEN)).toEqual(desligado);
    expect(lerOpcoesDiario(`${payload}.${assinatura.slice(0, -1)}${assinatura.endsWith("A") ? "B" : "A"}`, TOKEN)).toEqual(desligado);
    expect(lerOpcoesDiario(`${payload}.${assinatura}x`, TOKEN)).toEqual(desligado);
    expect(lerOpcoesDiario(payload, TOKEN)).toEqual(desligado);
    expect(lerOpcoesDiario("lixo", TOKEN)).toEqual(desligado);
    // A assinatura de um link não vale noutro
    expect(lerOpcoesDiario(o, "outrotokendeoutraobra0001")).toEqual(desligado);
  });

  it("as anotações não se forjam: ligar a no payload invalida a assinatura", () => {
    const o = assinarOpcoesDiario({ diario: true, anotacoes: false }, TOKEN)!;
    const [payload, assinatura] = o.split(".");
    const corpo = JSON.parse(Buffer.from(payload, "base64url").toString());
    expect(corpo.a).toBe(0);
    const forjado = Buffer.from(JSON.stringify({ ...corpo, a: 1 })).toString("base64url");
    expect(lerOpcoesDiario(`${forjado}.${assinatura}`, TOKEN)).toEqual({ diario: false, anotacoes: false, de: null, ate: null });
    expect(lerOpcoesDiario(o, TOKEN).anotacoes).toBe(false);
  });

  it("sem NEXTAUTH_SECRET: nos testes, um segredo de teste; fora deles, a opção simplesmente fica desligada", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "segredo-a");
    const comA = assinarOpcoesDiario({ diario: true }, TOKEN)!;
    vi.stubEnv("NEXTAUTH_SECRET", "segredo-b");
    expect(lerOpcoesDiario(comA, TOKEN).diario).toBe(false);
    vi.stubEnv("NEXTAUTH_SECRET", "");
    vi.stubEnv("NODE_ENV", "test");
    const deTeste = assinarOpcoesDiario({ diario: true }, TOKEN);
    expect(lerOpcoesDiario(deTeste, TOKEN).diario).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(assinarOpcoesDiario({ diario: true }, TOKEN)).toBeNull();
    expect(lerOpcoesDiario(deTeste, TOKEN).diario).toBe(false);
  });
});
