/**
 * Frivo IA, "Fechar a OS falando": a regra do cartão (lib/ia/fechar-os). O que falta aparece no passo e ele não se marca;
 * desmarcar um passo desmarca os que dependem dele; o Confirmar só leva o que está marcado e completo.
 */
import { describe, it, expect } from "vitest";
import {
  acertarMarcas, alternarPasso, faltaNoPasso, fechamentoValido, montarEdicao, passosFeitosValidos, resumoDosPassos, travadoPor, valorDaFatura,
  type FormularioFechar, type PassoDoFechamento, type PassoFechar,
} from "@/lib/ia/fechar-os";
import { feitoValido, propostaValida, semSelo } from "@/lib/ia/proposta";

const passo = (p: PassoFechar, precisa: PassoFechar[], x: Partial<PassoDoFechamento> = {}): PassoDoFechamento => ({ passo: p, situacao: "pronto", marcado: true, linhas: [], falta: [], precisa, ...x });
const base = (x: Partial<Record<PassoFechar, Partial<PassoDoFechamento>>> = {}): FormularioFechar => ({
  os: { numero: "OS-1284", cliente: "Restaurante Sabor da Terra" },
  passos: [
    passo("materiais", [], x.materiais), passo("concluir", [], x.concluir), passo("faturar", ["concluir"], x.faturar),
    passo("boleto", ["faturar"], x.boleto), passo("nota", ["faturar"], { marcado: false, ...x.nota }), passo("relatorio", ["concluir"], x.relatorio),
  ],
  materiais: [{ chave: "p1", nome: "Tubo de cobre 1/4", unidade: "m", quantidade: 2, detalhe: "", valorUnitario: 45 }],
  valorBase: 550, vencimento: "2027-01-10", parcelas: 1,
  cobranca: { dataCompetencia: "2026-12-31", categoriaId: "k-serv", formaPagamento: "BOLETO", contaBancariaId: "b1" },
  contatos: [{ id: "k1", nome: "Marta Dias", destino: "marta@cliente.exemplo", marcado: true }],
});
const marcados = (f: FormularioFechar) => f.passos.filter((p) => p.marcado).map((p) => p.passo);

describe("As marcas do cartão", () => {
  it("desmarcar a conclusão desmarca o que depende dela; o material fica", () => {
    expect(marcados(alternarPasso(base(), "concluir", false))).toEqual(["materiais"]);
  });
  it("desmarcar a fatura desmarca o boleto e deixa o relatório", () => {
    expect(marcados(alternarPasso(base(), "faturar", false))).toEqual(["materiais", "concluir", "relatorio"]);
  });
  it("marcar o boleto traz a fatura e a conclusão, e não traz a nota", () => {
    const nada = ["materiais", "concluir", "relatorio"].reduce((f, p) => alternarPasso(f, p as PassoFechar, false), base());
    expect(marcados(nada)).toEqual([]);
    expect(marcados(alternarPasso(nada, "boleto", true))).toEqual(["concluir", "faturar", "boleto"]);
  });
  it("com pendência na conclusão, nada que depende dela se marca, e o passo diz de quem depende", () => {
    const f = acertarMarcas(base({ concluir: { situacao: "falta", falta: ["Falta a foto do depois."] } }));
    expect(marcados(f)).toEqual(["materiais"]);
    expect(alternarPasso(f, "boleto", true)).toBe(f);
    expect(alternarPasso(f, "concluir", true)).toBe(f);
    expect(travadoPor(f, "boleto")?.passo).toBe("concluir");
  });
  it("o que já foi feito não trava nem se repete", () => {
    const f = acertarMarcas(base({ concluir: { situacao: "feito", marcado: true } }));
    expect(marcados(f)).toEqual(["materiais", "faturar", "boleto", "relatorio"]);
    expect(alternarPasso(f, "concluir", true)).toBe(f);
    expect(montarEdicao(f)!.passos).not.toContain("concluir");
  });
});

describe("O que o Confirmar leva", () => {
  it("só os passos marcados, com o material, o vencimento e quem recebe", () => {
    expect(montarEdicao(base(), "2026-12-31")).toEqual({
      passos: ["materiais", "concluir", "faturar", "boleto", "relatorio"], materiais: [{ chave: "p1", quantidade: 2 }], vencimento: "2027-01-10", parcelas: 1,
      cobranca: { dataCompetencia: "2026-12-31", categoriaId: "k-serv", formaPagamento: "BOLETO", contaBancariaId: "b1" }, contatoIds: ["k1"],
    });
  });
  it("passo desmarcado não leva nada dele", () => {
    const f = alternarPasso(alternarPasso(alternarPasso(base(), "faturar", false), "materiais", false), "relatorio", false);
    expect(montarEdicao(f)).toEqual({ passos: ["concluir"], materiais: [], vencimento: null, parcelas: 1, cobranca: null, contatoIds: [] });
  });
  it("quantidade em branco, vencimento passado ou ninguém marcado: diz o que falta e não confirma", () => {
    const semQtd = { ...base(), materiais: [{ ...base().materiais[0], quantidade: null }] };
    expect(faltaNoPasso(semQtd, semQtd.passos[0])).toEqual(["Informe a quantidade de Tubo de cobre 1/4."]);
    expect(montarEdicao(semQtd)).toBeNull();
    const passado = { ...base(), vencimento: "2026-12-10" };
    expect(faltaNoPasso(passado, passado.passos[2], "2026-12-31")).toEqual(["O vencimento já passou."]);
    expect(montarEdicao(passado, "2026-12-31")).toBeNull();
    const ninguem = { ...base(), contatos: [{ ...base().contatos[0], marcado: false }] };
    expect(montarEdicao(ninguem)).toBeNull();
    expect(montarEdicao({ ...ninguem, passos: alternarPasso(ninguem, "relatorio", false).passos })).not.toBeNull();
  });
  it("a cobrança pede a competência e a categoria, como a Nova receita; a forma e a conta podem ficar em branco", () => {
    const com = (x: object) => { const b = base(); return { ...b, cobranca: { ...b.cobranca!, ...x } }; };
    const falta = (f: FormularioFechar) => faltaNoPasso(f, f.passos.find((p) => p.passo === "faturar")!, "2026-12-31");
    expect(falta(com({ categoriaId: "" }))).toEqual(["Informe a categoria."]);
    expect(falta(com({ dataCompetencia: "" }))).toEqual(["Informe a data de competência."]);
    expect(montarEdicao(com({ categoriaId: "" }))).toBeNull();
    expect(montarEdicao(com({ formaPagamento: null, contaBancariaId: null }))!.cobranca).toMatchObject({ formaPagamento: null, contaBancariaId: null });
    // Sem Contas a receber no perfil: nada a escolher, e o passo sai com os padrões
    expect(montarEdicao({ ...base(), cobranca: null })).toMatchObject({ cobranca: null, parcelas: 1, vencimento: "2027-01-10" });
  });
  it("nada marcado não confirma", () => {
    expect(montarEdicao({ ...base(), passos: base().passos.map((p) => ({ ...p, marcado: false })) })).toBeNull();
  });
});

describe("O valor da fatura", () => {
  it("soma o material que entra agora e acompanha a quantidade e a marca", () => {
    expect(valorDaFatura(base())).toBe(640);
    expect(valorDaFatura({ ...base(), materiais: [{ ...base().materiais[0], quantidade: 2.5 }] })).toBe(662.5);
    expect(valorDaFatura(alternarPasso(base(), "materiais", false))).toBe(550);
  });
  it("sem acesso a valores, não há valor", () => { expect(valorDaFatura({ ...base(), valorBase: null })).toBeNull(); });
});

describe("O que chega na tela", () => {
  const proposta = { tipo: "fechar_os", titulo: "Concluir a OS-1284", linhas: ["OS: OS-1284"], avisos: [], token: "a.b", fechamento: base() };
  it("o cartão só abre com os passos, sempre na mesma ordem, e nada marcado sem poder sair", () => {
    const torto = { ...base({ concluir: { situacao: "pronto", falta: ["Falta a assinatura."] } }), passos: [...base({ concluir: { falta: ["Falta a assinatura."] } }).passos].reverse() };
    const p = propostaValida({ ...proposta, fechamento: torto })!;
    expect(p.fechamento!.passos.map((x) => x.passo)).toEqual(["materiais", "concluir", "faturar", "nota", "boleto", "relatorio"]);
    expect(marcados(p.fechamento!)).toEqual(["materiais"]);
    expect(propostaValida({ ...proposta, fechamento: undefined })).toBeNull();
    expect(fechamentoValido({ os: { numero: "OS-1" }, passos: [{ passo: "apagar" }] })).toBeNull();
  });
  it("os dados da OS e da cobrança passam só com o que se conhece", () => {
    const f = fechamentoValido({
      ...base(), parcelas: 60, os: { numero: "OS-1", cliente: "Sabor", id: "os1", local: "Loja 1", prazo: "2027-02-31", tipo: "Corretiva", descricao: "Split sem gelar", telefone: "1" },
      cobranca: { dataCompetencia: "31/12/2026", categoriaId: "k1", formaPagamento: "FIADO", contaBancariaId: "", valor: 1 },
    })!;
    expect(f.os).toEqual({ numero: "OS-1", cliente: "Sabor", id: "os1", local: "Loja 1", tipo: "Corretiva", descricao: "Split sem gelar" });
    expect([f.parcelas, f.cobranca]).toEqual([1, { dataCompetencia: "", categoriaId: "k1", formaPagamento: null, contaBancariaId: null }]);
    expect(fechamentoValido({ ...base(), cobranca: undefined })!.cobranca).toBeNull();
  });
  it("o link de resolver só aponta para dentro do sistema", () => {
    const com = (href: string) => fechamentoValido(base({ concluir: { situacao: "falta", falta: ["x"], resolver: { rotulo: "Abrir a OS", href } } }))!.passos[1].resolver;
    expect(com("/ordens/os1")).toEqual({ rotulo: "Abrir a OS", href: "/ordens/os1" });
    expect(com("//fora.exemplo")).toBeUndefined();
  });
  it("o modelo não recebe o selo nem os passos com ids", () => {
    expect(semSelo({ proposta })).toEqual({ proposta: { tipo: "fechar_os", titulo: "Concluir a OS-1284", linhas: ["OS: OS-1284"], avisos: [], situacao: "aguardando confirmação na tela" } });
  });
  it("o resultado diz o que foi feito e o que não saiu", () => {
    const passos = [{ passo: "concluir", situacao: "feito", texto: "OS concluída." }, { passo: "boleto", situacao: "faltou", texto: "O banco não respondeu." }, { passo: "outro", texto: "x" }];
    const f = feitoValido({ texto: "x", passos })!;
    expect(f.passos).toHaveLength(2);
    expect(resumoDosPassos("OS-1284", f.passos!)).toBe("OS-1284: 1 passo feito, 1 não saiu.");
    expect(resumoDosPassos("OS-1284", [f.passos![0]])).toBe("OS-1284: 1 passo feito.");
    expect(passosFeitosValidos([])).toBeNull();
  });
});
