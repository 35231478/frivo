/** Limite de desconto do perfil (24/12): a conta, o que passa do limite, o que acontece ao salvar e quem decide */
import { describe, expect, it } from "vitest";
import {
  abaixoDaTabela, contaDoDesconto, decisaoAoSalvar, motivoNaoDecide, passaDoPercentual, pctBR, travaDoDesconto, ROTULO_DESCONTO,
} from "@/lib/orcamentos/aprovacao-desconto";
import { contaDaTela } from "@/components/orcamento/aviso-limite-desconto";
import { bloqueioEnvio } from "@/lib/orcamentos/ciclo";
import { motivoSemCompartilhar, respostaPorFora } from "@/lib/orcamentos/painel";
import { motivoCriarVenda } from "@/lib/orcamentos/acoes-da-lista";
import { PRESETS, type Acao } from "@/lib/permissoes";

const linha = (quantidade: number, valorUnitario: number, tabela: number | null = null) => ({ quantidade, valorUnitario, valorTotal: quantidade * valorUnitario, tabela });

describe("a conta do desconto", () => {
  it("o desconto digitado sobre a soma dos itens", () => {
    expect(contaDoDesconto([linha(1, 600), linha(2, 200)], 100)).toEqual({ bruto: 1000, digitado: 100, abaixoTabela: 0, combinado: 0, total: 100, percentual: 10 });
  });
  it("o valor combinado da proposta recorrente, menor que o total dos itens, conta; igual, maior ou vazio, não", () => {
    expect(contaDoDesconto([linha(3, 200)], 0, null, 480)).toMatchObject({ bruto: 600, combinado: 120, total: 120, percentual: 20 });
    // Soma com o desconto digitado e com o preço abaixo da tabela, sem contar duas vezes
    expect(contaDoDesconto([linha(1, 900, 1000)], 50, null, 800)).toMatchObject({ bruto: 1000, digitado: 50, abaixoTabela: 100, combinado: 50, total: 200, percentual: 20 });
    for (const v of [600, 700, 0, "", null, undefined]) expect(contaDoDesconto([linha(3, 200)], 0, null, v), String(v)).toMatchObject({ combinado: 0, total: 0 });
  });
  it("o preço abaixo da tabela conta como desconto; o acima da tabela não compensa", () => {
    const c = contaDoDesconto([linha(1, 900, 1000), linha(1, 1200, 1000)], 0);
    expect(c).toMatchObject({ abaixoTabela: 100, bruto: 2200, total: 100 });
    expect(contaDoDesconto([linha(1, 900, 1000)], 90)).toMatchObject({ bruto: 1000, total: 190, percentual: 19 });
  });
  it("item sem cadastro ou sem preço de tabela vale o digitado", () => {
    expect(abaixoDaTabela(linha(3, 10))).toBe(0);
    expect(abaixoDaTabela(linha(3, 10, 0))).toBe(0);
  });
  it("serviço com materiais: a base, o material abaixo da tabela e o total digitado à mão", () => {
    const material = { quantidade: 2, quantidadePadrao: 0, valorVendaUnit: 40, comportamento: "INCLUSO_NO_SERVICO" as const, tabela: 50 };
    const s = { quantidade: 1, valorUnitario: 300, valorBase: 300, tabela: 350, ajusteMateriais: 80, valorTotal: 380, materiais: [material] };
    expect(abaixoDaTabela(s)).toBe(70);
    expect(abaixoDaTabela({ ...s, valorManual: true, valorTotal: 400 })).toBe(50);
  });
  it("exatamente no limite não passa, nem pelo arredondamento de vários grupos", () => {
    expect(passaDoPercentual(contaDoDesconto([linha(1, 1000)], 100), 10)).toBe(false);
    expect(passaDoPercentual(contaDoDesconto([linha(1, 1000)], 100.2), 10)).toBe(true);
    expect(passaDoPercentual(contaDoDesconto([linha(1, 333.33), linha(1, 333.33), linha(1, 333.33)], 100.02), 10)).toBe(false);
    expect(passaDoPercentual(contaDoDesconto([linha(1, 1000)], 1), 0)).toBe(true);
    expect(passaDoPercentual(contaDoDesconto([linha(1, 1000)], 999), null)).toBe(false);
  });
  it("a tela faz a mesma conta, com a tabela do cliente na frente do cadastro", () => {
    const item = { id: "l", catalogoId: "s1", descricao: "Limpeza", quantidade: 1, valorUnitario: 80 };
    const base = { servicos: [item], produtos: [], pecas: [], desconto: 0, regra: "INCLUSO" as never, catalogoServicos: [{ id: "s1", nome: "Limpeza", valorPadrao: 100 }], catalogoProdutos: [] };
    expect(contaDaTela(base).percentual).toBe(20);
    expect(contaDaTela({ ...base, tabela: { nome: "T", tipo: "X", itens: { s1: { valorFinal: 80, tipoPreco: "FIXO", descontoPercent: null } } } }).percentual).toBe(0);
    expect(contaDaTela({ ...base, catalogoServicos: [], combinado: "60" })).toMatchObject({ combinado: 20, percentual: 25 });
  });
});

describe("ao salvar", () => {
  const conta = (d: number) => contaDoDesconto([linha(1, 1000)], d);
  it("nada mudou: mantém. Dentro do limite: livre. Acima: aguarda", () => {
    expect(decisaoAoSalvar({ mudou: false, situacao: null, aprovadoPct: null, conta: conta(500), limite: 10 })).toBe("MANTEM");
    expect(decisaoAoSalvar({ mudou: true, situacao: "RECUSADO", aprovadoPct: null, conta: conta(100), limite: 10 })).toBe("LIVRE");
    expect(decisaoAoSalvar({ mudou: true, situacao: null, aprovadoPct: null, conta: conta(110), limite: 10 })).toBe("AGUARDANDO");
  });
  it("depois de aprovado, só volta a aguardar se passar do desconto aprovado", () => {
    expect(decisaoAoSalvar({ mudou: true, situacao: "APROVADO", aprovadoPct: 20, conta: conta(200), limite: 10 })).toBe("MANTEM");
    expect(decisaoAoSalvar({ mudou: true, situacao: "APROVADO", aprovadoPct: 20, conta: conta(210), limite: 10 })).toBe("AGUARDANDO");
  });
});

describe("quem decide e o que fica travado", () => {
  const o = { situacao: "AGUARDANDO" as const, pedidoPorId: "u1" };
  it("quem pediu não aprova o próprio, a não ser o Administrador", () => {
    expect(motivoNaoDecide(o, { id: "u1", podeAprovar: true, administrador: false })).toContain("próprio pedido");
    expect(motivoNaoDecide(o, { id: "u1", podeAprovar: true, administrador: true })).toBeNull();
    expect(motivoNaoDecide(o, { id: "u2", podeAprovar: true, administrador: false })).toBeNull();
    expect(motivoNaoDecide(o, { id: "u2", podeAprovar: false, administrador: false })).toContain("Sem permissão");
    expect(motivoNaoDecide({ ...o, situacao: "APROVADO" }, { id: "u2", podeAprovar: true, administrador: true })).toContain("não está aguardando");
  });
  it("o rótulo diz que falta aprovar o desconto, e não que falta o cliente aprovar", () => {
    expect(ROTULO_DESCONTO).toEqual({ AGUARDANDO: "Desconto a aprovar", APROVADO: "Desconto aprovado", RECUSADO: "Desconto recusado" });
  });
  it("aguardando ou recusado não envia, não aprova e não vira venda", () => {
    for (const descontoAprovacao of ["AGUARDANDO", "RECUSADO"] as const) {
      const trava = travaDoDesconto({ descontoAprovacao });
      expect(trava).toBeTruthy();
      expect(bloqueioEnvio({ status: "RASCUNHO", descontoAprovacao })).toBe(trava);
      expect(motivoSemCompartilhar("RASCUNHO", true, false, trava)).toBe(trava);
      expect(respostaPorFora("RASCUNHO", { aprova: true, edita: true, travaDesconto: trava }).aprovou).toBe(false);
      expect(motivoCriarVenda({ id: "o", codigo: "O", tokenPublico: "t", status: "RASCUNHO", etapa: "RASCUNHO", venda: false, proposta: false, desconto: { situacao: descontoAprovacao, naoDecide: null } }, { editar: true, aprovar: true })).toBe(trava);
    }
    expect(travaDoDesconto({ descontoAprovacao: "APROVADO" })).toBeNull();
    expect(travaDoDesconto({})).toBeNull();
  });
  it("na empresa nova, só o Administrador e o Supervisor nascem com Aprovar desconto", () => {
    const com = Object.entries(PRESETS).filter(([, p]) => (p.orcamentos as Partial<Record<Acao, boolean>> | undefined)?.aprovarDesconto).map(([k]) => k).sort();
    expect(com).toEqual(["ADMINISTRADOR", "SUPERVISOR"]);
  });
  it("o percentual sai com vírgula", () => { expect(pctBR(12.5)).toBe("12,5%"); });
});
