/** PRIMEIROS PASSOS (empresa nova): as regras puras — o corte pela data, os itens (no máximo 6), o próximo, o que some. */
import { describe, expect, it } from "vitest";
import { empresaNova, HREF_BIBLIOTECA, HREF_EU_ATENDO, HREF_IMPORTAR_CLIENTES, montarPrimeirosPassos, PRIMEIROS_PASSOS_DESDE, resumirPrimeirosPassos, type ContagemPrimeirosPassos } from "@/lib/implantacao/primeiros-passos";
import { completarVazios, sugestaoComEndereco } from "@/lib/cadastros/autofill-cnpj";
import { conferirEFaturar } from "@/lib/os/painel-conferir";
import { tudoFaturado } from "@/lib/faturamento/fatura";

const NADA: ContagemPrimeirosPassos = {
  dadosEmpresa: false, comApp: false, euAtendo: false, orcamento: null, aguardandoAprovacao: null, osSemVisita: null, temOs: false, temVisita: false, osConcluida: false, recebeu: false,
};
const TUDO = { equipe: true, orcamentos: true, ordens: true, financeiro: true };
const passos = (c: Partial<ContagemPrimeirosPassos> = {}, pode = TUDO) => montarPrimeirosPassos({ ...NADA, ...c }, pode);

describe("Primeiros passos", () => {
  it("só a empresa criada a partir do corte é nova; a que já usava o Frivo, não", () => {
    expect(empresaNova(new Date(PRIMEIROS_PASSOS_DESDE.getTime() - 1))).toBe(false);
    expect(empresaNova(PRIMEIROS_PASSOS_DESDE)).toBe(true);
    expect(empresaNova(null)).toBe(false);
  });
  it("6 itens, na ordem do trabalho, com um próximo só e título curto", () => {
    expect(passos().map((p) => p.id)).toEqual(["empresa", "campo", "orcamento", "agendar", "concluir", "receber"]);
    expect(passos().every((p) => p.titulo.length <= 40)).toBe(true);
    expect(resumirPrimeirosPassos(passos({ dadosEmpresa: true }))).toMatchObject({ feitos: 1, total: 6, proximo: { id: "campo" } });
  });
  it("sem nenhum serviço, o passo do orçamento oferece a biblioteca; com serviço, sem permissão ou já com orçamento, não", () => {
    const orc = (c: Partial<ContagemPrimeirosPassos>, pode = TUDO) => passos(c, pode).find((p) => p.id === "orcamento")!;
    expect(orc({ temServicos: false }).outro).toEqual({ href: HREF_BIBLIOTECA, rotulo: "Importar serviços" });
    expect(orc({ temServicos: true }).outro).toBeUndefined();
    expect(orc({ temServicos: false }, { ...TUDO, acesso: false } as typeof TUDO).outro).toBeUndefined();
    expect(orc({ temServicos: false, aguardandoAprovacao: { id: "o1" } }).outro).toBeUndefined();
  });
  it("quem trabalha sozinho tem o segundo caminho; com a própria ficha, a OS conclui no app", () => {
    const campo = (c: Partial<ContagemPrimeirosPassos>) => passos(c).find((p) => p.id === "campo")!;
    expect(campo({}).outro?.href).toBe(HREF_EU_ATENDO);
    expect(campo({}).outro?.destaque).toBe(true);
    // Técnico já cadastrado: o destaque passa para o convite
    expect(campo({ semConvite: { id: "t1" } }).outro?.destaque).toBe(false);
    expect(campo({ euAtendo: true }).outro).toBeUndefined();
    expect(passos({ euAtendo: true }).find((p) => p.id === "concluir")!.href).toBe("/tecnico");
  });
  it("técnico cadastrado sem convite: o passo diz o que falta e abre o acesso dele; convidado, está feito", () => {
    const campo = (c: Partial<ContagemPrimeirosPassos>, pode = {}) => passos(c, { ...TUDO, ...pode }).find((p) => p.id === "campo")!;
    expect(campo({ semConvite: { id: "t1" } })).toMatchObject({ feito: false, titulo: "Convidar quem atende em campo", botao: "Enviar convite", href: "/colaboradores/t1/editar?aba=acesso" });
    expect(campo({ semConvite: { id: "t1" } }, { acesso: false }).href).toBe("/colaboradores/novo");
    expect(campo({ semConvite: { id: "t2" }, comApp: true }).feito).toBe(true);
  });
  it("orçamento esperando resposta leva à aprovação; a OS sem visita leva à própria OS", () => {
    expect(passos({ orcamento: { id: "o1" }, aguardandoAprovacao: { id: "o1" } }).find((p) => p.id === "orcamento")).toMatchObject({ feito: false, href: "/orcamentos/o1" });
    expect(passos({ temOs: true, osSemVisita: { id: "s1" } }).find((p) => p.id === "agendar")!.href).toBe("/ordens/s1");
  });
  it("OS aberta sem orçamento: o passo do orçamento sai da lista, em vez de aparecer feito sem existir", () => {
    const ids = (c: Partial<ContagemPrimeirosPassos>) => passos(c).map((p) => p.id);
    expect(ids({ temOs: true })).toEqual(["empresa", "campo", "agendar", "concluir", "receber"]);
    expect(passos({ temOs: true, orcamento: { id: "o1" } }).find((p) => p.id === "orcamento")!.feito).toBe(true);
    expect(passos().find((p) => p.id === "orcamento")!.feito).toBe(false);
  });
  it("sem nenhum cliente, a primeira visita oferece a planilha; com cliente, sem permissão ou sem a informação, não", () => {
    const agendar = (c: Partial<ContagemPrimeirosPassos>, clientes?: boolean) => passos(c, { ...TUDO, clientes } as typeof TUDO).find((p) => p.id === "agendar")!;
    expect(agendar({ temClientes: false }, true).outro).toEqual({ href: HREF_IMPORTAR_CLIENTES, rotulo: "Importar clientes" });
    expect([agendar({ temClientes: true }, true).outro, agendar({ temClientes: false }, false).outro, agendar({}, true).outro]).toEqual([undefined, undefined, undefined]);
  });
  it("dados da empresa salvos pela metade: o passo diz o que falta; completo, some a linha", () => {
    const empresa = (c: Partial<ContagemPrimeirosPassos>) => passos(c).find((p) => p.id === "empresa")!;
    expect(empresa({ faltaNaEmpresa: ["endereço", "cidade"] }).falta).toBe("Falta: endereço, cidade");
    expect(empresa({ dadosEmpresa: true, faltaNaEmpresa: [] }).falta).toBeUndefined();
  });
  it("sem logo, o passo feito oferece o envio e a contagem segue; com ela, não sobra nada", () => {
    const empresa = (temLogo: boolean) => passos({ dadosEmpresa: true, temLogo }).find((p) => p.id === "empresa")!;
    expect(empresa(false)).toMatchObject({ feito: true, complemento: "Enviar a logo" });
    expect(empresa(true).complemento).toBeUndefined();
  });
  it("com OS concluída e sem cobrança, o recebimento começa por ela; já cobrada, em Contas a receber", () => {
    const receber = (c: Partial<ContagemPrimeirosPassos>) => passos(c).find((p) => p.id === "receber")!;
    expect(receber({ osConcluida: true, osACobrar: { id: "s1" } })).toMatchObject({ href: "/ordens/s1?aba=cobranca", botao: "Cobrar a OS" });
    expect(receber({ osConcluida: true }).botao).toBe("Contas a receber");
    // A aprovação do orçamento já criou a fatura: vai direto nela, para quem abre faturas
    const comFatura = { osConcluida: true, osACobrar: { id: "s1" }, faturaAReceber: { id: "f1" } };
    expect(receber(comFatura)).toMatchObject({ href: "/financeiro/faturas/f1", botao: "Abrir a fatura" });
    expect(passos(comFatura, { ...TUDO, faturas: false } as typeof TUDO).find((p) => p.id === "receber")!.botao).toBe("Cobrar a OS");
  });
  it("sem a permissão, o item não aparece; tudo feito, o cartão some", () => {
    expect(passos({}, { ...TUDO, financeiro: false }).map((p) => p.id)).not.toContain("receber");
    expect(resumirPrimeirosPassos(passos({ dadosEmpresa: true, comApp: true, temOs: true, temVisita: true, osConcluida: true, recebeu: true }))).toBeNull();
    expect(resumirPrimeirosPassos([])).toBeNull();
  });
});

describe("Empresa nova: o que a Receita já trouxe não se digita de novo", () => {
  it("o cadastro rápido do cliente aproveita o endereço, com a rua no campo que o CEP também preenche", () => {
    expect(sugestaoComEndereco({ nome: "PADARIA LTDA", cep: "74083-010", endereco: " RUA 10 ", numero: "45", bairro: "", cidade: "GOIANIA", estado: "GO", optanteSimples: true }))
      .toEqual({ nome: "PADARIA LTDA", cep: "74083-010", logradouro: "RUA 10", numero: "45", cidade: "GOIANIA", estado: "GO" });
    expect(sugestaoComEndereco(null)).toEqual({});
  });
  it("em Dados da empresa, só o que está vazio", () => {
    expect(completarVazios({ nome: "Clima", telefone: "", email: null }, { nome: "OUTRO", telefone: "(62) 3333-0000", email: "a@b.c" }, ["nome", "telefone", "email"]))
      .toEqual({ telefone: "(62) 3333-0000", email: "a@b.c" });
  });
});

describe("OS que veio do orçamento já faturado", () => {
  it("o painel Conferir só aprova: não oferece faturar o que já está em fatura", () => {
    const quem = { conferir: true, faturar: true, concluir: true }, os = { contrato: false, nadaACobrar: false };
    expect(conferirEFaturar(quem, os)).toBe(true);
    expect(conferirEFaturar(quem, { ...os, jaFaturada: true })).toBe(false);
  });
  it("tudo faturado é o saldo zerado, e não a fatura em partes nem a origem sem fatura", () => {
    expect(tudoFaturado({ total: 250, faturado: 250 })).toBe(true);
    expect(tudoFaturado({ total: 250, faturado: 100 })).toBe(false);
    expect(tudoFaturado({ total: 250, faturado: 0 })).toBe(false);
    expect(tudoFaturado(null)).toBe(false);
  });
});
