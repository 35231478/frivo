/**
 * Anotações 01/12 (D): as regras puras da ART — situação pelo término, o que vence (individual × itens da múltipla),
 * a etapa do aviso (aviso, lembrete, nunca repetir), a capacidade em TR, a validação e o texto da renovação
 * (a mesma fonte para o e-mail e o WhatsApp). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  alvosDaArt, arquivoNoPlano, clientesDaArt, itemQueCobre, resumoDosClientes, artSchema, btuDe, chaveEnvio, etapaDevida, htmlRenovacao, itemArtSchema, linhasRenovacao, objetoPadrao,
  renovacaoSchema, situacaoDoTermino, textoDias, textoWhatsappRenovacao, totalTr, valorDe, type DadosRenovacao,
} from "@/lib/arts/art";

const AGORA = new Date("2027-03-10T15:00:00Z");

describe("situação da ART pelo término", () => {
  it("vigente, vencendo (dentro do aviso), vencida, sem término e encerrada", () => {
    expect(situacaoDoTermino("2027-06-30", false, 30, AGORA).situacao).toBe("VIGENTE");
    expect(situacaoDoTermino("2027-04-09", false, 30, AGORA)).toEqual({ situacao: "VENCENDO", dias: 30 });
    expect(situacaoDoTermino("2027-03-10", false, 30, AGORA)).toEqual({ situacao: "VENCENDO", dias: 0 });
    expect(situacaoDoTermino("2027-03-07", false, 30, AGORA)).toEqual({ situacao: "VENCIDA", dias: -3 });
    expect(situacaoDoTermino(null, false, 30, AGORA)).toEqual({ situacao: "SEM_TERMINO", dias: null });
    expect(situacaoDoTermino("2027-03-07", true, 30, AGORA)).toEqual({ situacao: "ENCERRADA", dias: null });
  });
  it("o texto dos dias", () => {
    expect([textoDias(0), textoDias(1), textoDias(12), textoDias(-1), textoDias(-3), textoDias(null)])
      .toEqual(["vence hoje", "vence em 1 dia", "vence em 12 dias", "venceu há 1 dia", "venceu há 3 dias", "sem término"]);
  });
});

describe("o que vence numa ART", () => {
  it("individual: a própria ART; múltipla: cada item aberto, com o término dele (ou o da ART); encerrada: nada", () => {
    expect(alvosDaArt({ id: "a1", tipo: "INDIVIDUAL", termino: "2027-04-01", encerradaEm: null, itens: [{ id: "i1", termino: "2027-05-01", encerradoEm: null }] }))
      .toEqual([{ artId: "a1", itemId: null, termino: "2027-04-01" }]);
    expect(alvosDaArt({ id: "a2", tipo: "MULTIPLA", termino: "2027-12-31", encerradaEm: null, itens: [
      { id: "i1", termino: "2027-05-01", encerradoEm: null }, { id: "i2", termino: null, encerradoEm: null }, { id: "i3", termino: "2027-04-01", encerradoEm: "2027-03-01" },
    ] })).toEqual([{ artId: "a2", itemId: "i1", termino: "2027-05-01" }, { artId: "a2", itemId: "i2", termino: "2027-12-31" }]);
    expect(alvosDaArt({ id: "a3", tipo: "INDIVIDUAL", termino: "2027-04-01", encerradaEm: "2027-03-01", itens: [] })).toEqual([]);
  });
  it("a chave do envio separa a ART e o item (um aviso por ART/item)", () => {
    expect(chaveEnvio({ artId: "a1", itemId: null }, "AVISO")).toBe("art:a1|AVISO");
    expect(chaveEnvio({ artId: "a1", itemId: "i9" }, "LEMBRETE")).toBe("item:i9|LEMBRETE");
  });
});

describe("a etapa do envio: aviso N dias antes, lembrete perto do fim, sem repetir", () => {
  const cfg = { avisoDias: 30, lembreteDias: 7 };
  const nada = new Set<string>();
  it("fora da janela não manda; dentro do aviso, AVISO; dentro do lembrete, LEMBRETE", () => {
    expect(etapaDevida(31, cfg, nada)).toBeNull();
    expect(etapaDevida(30, cfg, nada)).toBe("AVISO");
    expect(etapaDevida(8, cfg, nada)).toBe("AVISO");
    expect(etapaDevida(7, cfg, nada)).toBe("LEMBRETE");
    expect(etapaDevida(-30, cfg, nada)).toBe("LEMBRETE");
    expect(etapaDevida(-31, cfg, nada)).toBeNull();
    expect(etapaDevida(null, cfg, nada)).toBeNull();
  });
  it("o que já foi não volta: aviso mandado não repete; lembrete mandado encerra", () => {
    expect(etapaDevida(20, cfg, new Set(["AVISO"]))).toBeNull();
    expect(etapaDevida(5, cfg, new Set(["AVISO"]))).toBe("LEMBRETE");
    expect(etapaDevida(5, cfg, new Set(["AVISO", "LEMBRETE"]))).toBeNull();
    // Cadastrada já perto do fim: vai direto o lembrete (uma vez só)
    expect(etapaDevida(3, cfg, new Set(["LEMBRETE"]))).toBeNull();
  });
  it("a empresa escolhe os dias", () => {
    expect(etapaDevida(45, { avisoDias: 60, lembreteDias: 15 }, nada)).toBe("AVISO");
    expect(etapaDevida(15, { avisoDias: 60, lembreteDias: 15 }, nada)).toBe("LEMBRETE");
  });
});

describe("capacidade em TR", () => {
  it("lê BTU/h e TR nos formatos de sempre", () => {
    expect([btuDe("48000"), btuDe("48.000 BTU/h"), btuDe("5 TR"), btuDe("5,5 tr"), btuDe("sem placa"), btuDe(null), btuDe("0")])
      .toEqual([48000, 48000, 60000, 66000, null, null, null]);
  });
  it("soma em TR e conta quem ficou de fora", () => {
    expect(totalTr(["48.000 BTU/h", "5 TR", "12000", null, "?"])).toEqual({ tr: 10, semCapacidade: 2 });
  });
});

describe("validação", () => {
  it("ART: cliente e número obrigatórios; término não antes do início; valor em reais", () => {
    const r = artSchema.safeParse({ clienteId: "", numero: " " });
    expect(r.success).toBe(false);
    expect(artSchema.safeParse({ clienteId: "c1", numero: "SP-1", inicio: "2027-02-01", termino: "2027-01-01" }).success).toBe(false);
    const ok = artSchema.parse({ clienteId: "c1", numero: " SP-1 ", valor: "1.234,56", inicio: "", termino: "2027-12-31" });
    expect(ok).toMatchObject({ numero: "SP-1", tipo: "INDIVIDUAL", valor: 1234.56, inicio: null, termino: "2027-12-31" });
    expect(artSchema.safeParse({ clienteId: "c1", numero: "SP-1", valor: "-3" }).success).toBe(false);
    expect([valorDe(""), valorDe("R$ 10"), valorDe(2.555), valorDe("abc")]).toEqual([null, 10, 2.56, "invalido"]);
  });
  it("item: precisa do contrato, do local ou do contratante", () => {
    expect(itemArtSchema.safeParse({}).success).toBe(false);
    expect(itemArtSchema.safeParse({ contratante: "Condomínio Aurora (fictício)" }).success).toBe(true);
  });
  it("renovação pelo link: número, início e término obrigatórios", () => {
    expect(renovacaoSchema.safeParse({ numero: "SP-2", inicio: "2027-04-01" }).success).toBe(false);
    expect(renovacaoSchema.safeParse({ numero: "SP-2", inicio: "2027-04-01", termino: "2027-03-01" }).success).toBe(false);
    expect(renovacaoSchema.safeParse({ numero: "SP-2", inicio: "2027-04-01", termino: "2028-03-31" }).success).toBe(true);
  });
});

describe("o texto da renovação (e-mail e WhatsApp da mesma fonte)", () => {
  const base: DadosRenovacao = {
    empresaNome: "Ventura Climatização (fictícia)", rtNome: "Eng. Fictício", origem: "ITEM_MULTIPLA",
    artNumero: "SP-100", artInicio: "01/04/2026", artTermino: "31/03/2027", dias: 21,
    contratante: { nome: "Condomínio Aurora <fictício>", documento: "00.000.000/0001-00", endereco: "Rua Exemplo, 100", cep: "01000-000" },
    local: { nome: "Torre A", endereco: "Rua Exemplo, 100", cep: "01000-000" },
    contrato: { numero: "CT-7", vigencia: "01/04/2026 a 31/03/2027", valorMensal: "R$ 1.000,00", valorPeriodo: "R$ 12.000,00" },
    aguardandoContrato: false, trTotal: "10 TR", sistemas: ["Split", "VRF"], objeto: "Manutenção (fictícia)",
    link: "https://exemplo.invalid/art/tok", validadeLink: "15/04/2027",
  };
  it("traz contratante, CNPJ, endereço e CEP, local, contrato, vigência, valores, TR, sistema, objeto, ART anterior e o tipo", () => {
    const rot = linhasRenovacao(base).map((l) => l.rotulo);
    expect(rot).toEqual(["Contratante", "CNPJ/CPF", "Endereço do contratante", "Local", "Endereço do local", "Contrato", "Vigência do contrato",
      "Valor mensal", "Valor do período", "Capacidade total (TR)", "Tipo de sistema", "Objeto", "ART anterior", "Tipo"]);
    expect(linhasRenovacao(base).find((l) => l.rotulo === "ART anterior")?.valor).toBe("SP-100 — término 31/03/2027");
    expect(linhasRenovacao({ ...base, origem: "INDIVIDUAL" }).at(-1)?.valor).toBe("ART individual");
  });
  it("contrato sem vigência confirmada: \"aguardando renovação do contrato\" no e-mail e no WhatsApp", () => {
    const d = { ...base, aguardandoContrato: true };
    expect(linhasRenovacao(d).find((l) => l.rotulo === "Vigência do contrato")?.valor).toMatch(/aguardando renovação do contrato/);
    expect(htmlRenovacao(d)).toMatch(/Aguardando renovação do contrato/);
    expect(textoWhatsappRenovacao(d)).toMatch(/Aguardando renovação do contrato/);
    expect(htmlRenovacao(base)).not.toMatch(/Aguardando renovação/);
  });
  it("o HTML escapa o que veio do cadastro; o WhatsApp leva o link e a validade", () => {
    expect(htmlRenovacao(base)).toContain("Condomínio Aurora &lt;fictício&gt;");
    expect(htmlRenovacao(base)).not.toContain("<fictício>");
    const w = textoWhatsappRenovacao(base);
    expect(w).toMatch(/^Olá, Eng\. Fictício\. A ART SP-100 \(item de ART múltipla\) vence em 21 dias/);
    expect(w).toContain("https://exemplo.invalid/art/tok");
    expect(w).toContain("válido até 15/04/2027");
  });
  it("o objeto padrão quando o contrato não descreve os serviços", () => {
    expect(objetoPadrao({ sistemas: ["Split"], trTotal: "10 TR", local: "Torre A", contrato: "CT-7" }))
      .toBe("Manutenção preventiva e corretiva dos sistemas de climatização (Split), capacidade total de 10 TR, no local Torre A, conforme o contrato nº CT-7, com Plano de Manutenção, Operação e Controle (PMOC) conforme a Lei 13.589/2018.");
  });
});

describe("a múltipla com vários clientes", () => {
  const i = (id: string, extra: Record<string, unknown> = {}) => ({ id, clienteId: null as string | null, contratoId: null as string | null, unidadeId: null as string | null, arquivoNome: null as string | null, encerradoEm: null as string | null, ...extra });
  const art = (itens: ReturnType<typeof i>[], extra: Record<string, unknown> = {}) => ({ tipo: "MULTIPLA", clienteId: "c1", arquivoNome: "geral.pdf" as string | null, itens, ...extra });

  it("o item que vale para o plano: o do contrato, o do local, o do cliente; nunca o de outro contrato ou de outro cliente", () => {
    const a = art([i("i1", { contratoId: "k1" }), i("i2", { clienteId: "c2", contratoId: "k2" }), i("i3", { clienteId: "c2", unidadeId: "u3" }), i("i4", { clienteId: "c3" })]);
    const de = (clienteId: string, contratoId: string | null = null, unidadeId: string | null = null) => itemQueCobre(a, { clienteId, contratoId, unidadeId })?.id ?? null;
    expect([de("c1", "k1"), de("c2", "k2"), de("c2", null, "u3"), de("c3", "k9", "u9")]).toEqual(["i1", "i2", "i3", "i4"]);
    expect([de("c1", "k7"), de("c2"), de("c9")]).toEqual([null, null, null]);
    expect(de("c1")).toBe("i1"); // o único item do cliente, para o plano sem contrato
  });

  it("o arquivo geral só serve quando a ART é de um cliente só; o do item vem antes, inclusive o já encerrado", () => {
    const p1 = { clienteId: "c1", contratoId: "k1" };
    expect(arquivoNoPlano(art([i("i1", { contratoId: "k1" })]), p1)).toEqual({ itemId: null });
    expect(arquivoNoPlano(art([i("i1", { contratoId: "k1" }), i("i2", { clienteId: "c2" })]), p1)).toBeNull();
    expect(arquivoNoPlano(art([i("i1", { contratoId: "k1", arquivoNome: "x.pdf" }), i("i2", { clienteId: "c2" })]), p1)).toEqual({ itemId: "i1" });
    expect(arquivoNoPlano(art([i("i1", { contratoId: "k1", arquivoNome: "x.pdf", encerradoEm: "2027-01-01" }), i("i2", { clienteId: "c2" })]), p1)).toEqual({ itemId: "i1" });
    expect(arquivoNoPlano(art([], { tipo: "INDIVIDUAL", arquivoNome: null }), p1)).toBeNull();
  });

  it("os clientes da ART: sem repetir, dos itens abertos; sem item, o da ART", () => {
    const c = (id: string) => ({ id, nome: `Cliente ${id}` });
    const de = (itens: { cliente: { id: string; nome: string } | null; encerradoEm: string | null }[]) => resumoDosClientes(clientesDaArt({ cliente: c("c1"), itens }).map((x) => x.nome));
    expect(de([])).toBe("Cliente c1");
    expect(de([{ cliente: c("c2"), encerradoEm: null }])).toBe("Cliente c2");
    expect(de([{ cliente: null, encerradoEm: null }, { cliente: c("c2"), encerradoEm: null }, { cliente: c("c2"), encerradoEm: null }, { cliente: c("c3"), encerradoEm: "2027-01-01" }])).toBe("Cliente c1 e mais 1");
  });
});
