/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 2) — as regras puras da tela de Atendimento:
 *  - o PAPEL de cada pessoa (Atender, Ver todas, Gerenciar; o administrador pode tudo);
 *  - quem VÊ qual conversa (e o filtro do banco que corresponde);
 *  - o que cada um pode FAZER: responder, assumir, tomar, devolver, transferir, encerrar, reabrir — e a frase de por
 *    que não pode responder;
 *  - lido/não lido, filtros, busca, título e hora curta da lista.
 */
import { describe, expect, it } from "vitest";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import {
  acoesPermitidas, ehFiltro, entraNoAtendimento, filtroDaBusca, filtroDaLista, filtroDeVisibilidade, horaCurta, motivoSemResposta,
  naoLida, papelNoAtendimento, podeVer, tituloDaConversa, type PapelAtendimento,
} from "@/lib/whatsapp/atendimento";

const papel = (o: Partial<PapelAtendimento>): PapelAtendimento => ({ usuarioId: "eu", atender: false, verTodas: false, gerenciar: false, ...o });
const ATENDE = papel({ atender: true });
const SUPERVISOR = papel({ atender: true, verTodas: true });
const SO_LE = papel({ verTodas: true });
const NADA = papel({});
const semDono = { atendenteId: null, situacao: "ABERTA" };
const minha = { atendenteId: "eu", situacao: "ABERTA" };
const deOutra = { atendenteId: "outra", situacao: "ABERTA" };
const encerrada = { atendenteId: null, situacao: "ENCERRADA" };

describe("O papel no Atendimento", () => {
  it("lê as permissões do perfil; o administrador pode tudo", () => {
    expect(papelNoAtendimento({ id: "u", permissoes: montarPermissoes({ atendimento: ["atender"] }) })).toEqual({ usuarioId: "u", atender: true, verTodas: false, gerenciar: false });
    expect(papelNoAtendimento({ id: "u", permissoes: montarPermissoes({}), role: "ADMIN" })).toMatchObject({ atender: true, verTodas: true, gerenciar: true });
    expect(papelNoAtendimento({ id: "u", permissoes: permissoesTotais() })).toMatchObject({ atender: true, verTodas: true, gerenciar: true });
    expect(papelNoAtendimento({ id: "u", permissoes: montarPermissoes({ ordens: ["visualizar"] }) })).toMatchObject({ atender: false, verTodas: false });
  });

  it("entra na tela quem atende ou acompanha", () => {
    expect([ATENDE, SO_LE, SUPERVISOR, NADA].map(entraNoAtendimento)).toEqual([true, true, true, false]);
  });
});

describe("Quem vê qual conversa", () => {
  it("Atender: as sem dono e as suas; Ver todas: todas; sem nada: nenhuma", () => {
    expect([semDono, minha, deOutra, encerrada].map((c) => podeVer(ATENDE, c))).toEqual([true, true, false, true]);
    expect([semDono, minha, deOutra, encerrada].map((c) => podeVer(SO_LE, c))).toEqual([true, true, true, true]);
    expect([semDono, minha, deOutra].map((c) => podeVer(NADA, c))).toEqual([false, false, false]);
  });

  it("o filtro do banco corresponde", () => {
    expect(filtroDeVisibilidade(SO_LE)).toEqual({});
    expect(filtroDeVisibilidade(NADA)).toBeNull();
    expect(filtroDeVisibilidade(ATENDE)).toEqual({ OR: [{ atendenteId: null }, { atendenteId: "eu" }] });
  });
});

describe("O que cada um pode fazer", () => {
  it("quem atende: responde, assume e encerra a sem dono (não transfere o que não é seu); responde, devolve, transfere e encerra a sua", () => {
    expect(acoesPermitidas(ATENDE, semDono)).toEqual({ responder: true, assumir: true, tomar: false, soltar: false, transferir: false, encerrar: true, reabrir: false });
    expect(acoesPermitidas(ATENDE, minha)).toEqual({ responder: true, assumir: false, tomar: false, soltar: true, transferir: true, encerrar: true, reabrir: false });
    expect(Object.values(acoesPermitidas(ATENDE, deOutra)).some(Boolean)).toBe(false);
    expect(acoesPermitidas(ATENDE, encerrada)).toMatchObject({ responder: false, encerrar: false, reabrir: true });
  });

  it("supervisor (atende e vê todas): TOMA a de outra pessoa, devolve, transfere e encerra; não responde sem tomar", () => {
    expect(acoesPermitidas(SUPERVISOR, deOutra)).toEqual({ responder: false, assumir: false, tomar: true, soltar: true, transferir: true, encerrar: true, reabrir: false });
  });

  it("só Ver todas é LEITURA: nada a fazer; se ainda é dona de uma (perdeu o Atender), só pode devolvê-la à fila", () => {
    for (const c of [semDono, deOutra, encerrada]) expect(Object.values(acoesPermitidas(SO_LE, c)).some(Boolean)).toBe(false);
    expect(acoesPermitidas(SO_LE, minha)).toEqual({ responder: false, assumir: false, tomar: false, soltar: true, transferir: false, encerrar: false, reabrir: false });
  });

  it("a frase de por que não pode responder", () => {
    expect(motivoSemResposta(ATENDE, semDono)).toBeNull();
    expect(motivoSemResposta(SO_LE, semDono)).toMatch(/não atende/);
    expect(motivoSemResposta(ATENDE, encerrada)).toMatch(/Reabra/);
    expect(motivoSemResposta(SUPERVISOR, { ...deOutra, atendenteNome: "Bia" })).toBe("Em atendimento por Bia: só quem atende responde.");
  });
});

describe("A lista", () => {
  it("não lida: o cliente escreveu depois de onde a pessoa leu (nunca leu = não lida)", () => {
    expect(naoLida(null, null)).toBe(false);
    expect(naoLida("2027-01-01T10:00:00Z", null)).toBe(true);
    expect(naoLida("2027-01-01T10:00:00Z", "2027-01-01T10:00:00Z")).toBe(false);
    expect(naoLida("2027-01-01T10:00:01Z", new Date("2027-01-01T10:00:00Z"))).toBe(true);
  });

  it("os filtros", () => {
    expect(ehFiltro("minhas")).toBe(true);
    expect(ehFiltro("todas")).toBe(false);
    expect(filtroDaLista("minhas", "eu")).toEqual({ situacao: "ABERTA", atendenteId: "eu" });
    expect(filtroDaLista("semDono", "eu")).toEqual({ situacao: "ABERTA", atendenteId: null });
    expect(filtroDaLista("encerradas", "eu")).toEqual({ situacao: "ENCERRADA" });
    expect(filtroDaLista("naoLidas", "eu")).toEqual({ situacao: "ABERTA" });
  });

  it("a busca: nome do perfil e cliente vinculado sempre; telefone só com 4 dígitos ou mais", () => {
    const nome = (t: string) => [
      { nomePerfil: { contains: t, mode: "insensitive" } },
      { cliente: { OR: [{ nome: { contains: t, mode: "insensitive" } }, { nomeFantasia: { contains: t, mode: "insensitive" } }] } },
    ];
    expect(filtroDaBusca("  ")).toBeNull();
    expect(filtroDaBusca("Ana 12")).toEqual({ OR: nome("Ana 12") });
    expect(filtroDaBusca("(62) 9999")).toEqual({ OR: [...nome("(62) 9999"), { telefone: { contains: "629999" } }] });
  });

  it("título: o nome do perfil, ou o telefone", () => {
    expect(tituloDaConversa({ nomePerfil: " Marcos ", telefoneFormatado: "(62) 99999-0000" })).toBe("Marcos");
    expect(tituloDaConversa({ nomePerfil: null, telefoneFormatado: "(62) 99999-0000" })).toBe("(62) 99999-0000");
  });

  it("hora curta, no fuso de São Paulo: hoje a hora, ontem, na semana o dia, antes a data", () => {
    const agora = new Date("2027-04-08T15:00:00-03:00"); // quinta
    expect(horaCurta("2027-04-08T09:05:00-03:00", agora)).toBe("09:05");
    expect(horaCurta("2027-04-07T23:59:00-03:00", agora)).toBe("ontem");
    expect(horaCurta("2027-04-05T10:00:00-03:00", agora)).toBe("seg");
    expect(horaCurta("2027-03-20T10:00:00-03:00", agora)).toBe("20/03");
    expect(horaCurta(null, agora)).toBe("");
  });
});
