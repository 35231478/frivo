/** Biblioteca de climatização (serviços e produtos): o conteúdo, sem banco. */
import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_SERVICO, EQUIPAMENTOS_SERVICO, FAMILIAS, jaNoCadastro, MAX_ITENS_IMPORTACAO, origemDoItem, PRODUTOS, produtoDaBiblioteca, produtosDosServicos, SERVICOS, servicoDaBiblioteca,
  textoPessoas, textoTempo,
} from "@/lib/climatizacao/biblioteca";
import { chaveNome } from "@/lib/empresa/padroes";
import { UNIDADES_PADRAO } from "@/lib/estoque/unidades-medida";
import { CADASTROS } from "@/lib/cadastros/registro";

const TEXTOS = [...SERVICOS, ...PRODUTOS].flatMap((x) => [x.nome, x.descricao ?? ""]).filter(Boolean);

describe("conteúdo da biblioteca", () => {
  it("ids e nomes não se repetem, e tudo cabe em um pedido", () => {
    for (const lista of [SERVICOS, PRODUTOS]) {
      expect(new Set(lista.map((x) => x.id)).size).toBe(lista.length);
      expect(new Set(lista.map((x) => chaveNome(x.nome))).size).toBe(lista.length);
      expect(lista.length).toBeLessThanOrEqual(MAX_ITENS_IMPORTACAO);
    }
  });
  it("todo grupo pedido tem serviço, e todo tipo de equipamento e família aparece", () => {
    for (const c of CATEGORIAS_SERVICO) expect(SERVICOS.some((s) => s.categoria === c.id), c.nome).toBe(true);
    for (const e of EQUIPAMENTOS_SERVICO) expect(SERVICOS.some((s) => s.equipamentos.includes(e.id)), e.nome).toBe(true);
    for (const f of FAMILIAS) expect(PRODUTOS.some((p) => p.familia === f.id), f.nome).toBe(true);
  });
  it("cada serviço tem tempo, equipe, descrição e materiais que existem, sem repetir", () => {
    for (const s of SERVICOS) {
      expect(s.horas, s.id).toBeGreaterThan(0);
      expect(s.pessoas, s.id).toBeGreaterThanOrEqual(1);
      expect(s.descricao.length, s.id).toBeGreaterThan(30);
      expect(new Set(s.materiais.map((m) => m.produto)).size, s.id).toBe(s.materiais.length);
      for (const m of s.materiais) { expect(produtoDaBiblioteca(m.produto), `${s.id}: ${m.produto}`).not.toBeNull(); expect(m.quantidade).toBeGreaterThan(0); }
    }
  });
  it("não traz preço, custo nem dado fiscal", () => {
    for (const x of [...SERVICOS, ...PRODUTOS]) expect(Object.keys(x).filter((k) => /valor|preco|custo|ncm|cest|lc116|aliquota|iss/i.test(k)), x.id).toEqual([]);
    expect(TEXTOS.filter((t) => /R\$|preço|valor/i.test(t))).toEqual([]);
  });
  it("não traz marca nem nome de empresa", () => {
    const marcas = /\b(LG|Samsung|Daikin|Midea|Carrier|Springer|Elgin|Gree|Fujitsu|Electrolux|Consul|Hitachi|Komeco|Philco|Trane|York|Embraco|Armaflex|Freon|Forane|Suva|Honeywell|Chemours|Termofrio)\b/i;
    expect(TEXTOS.filter((t) => marcas.test(t))).toEqual([]);
  });
  it("as unidades são as do cadastro de produto e de serviço", () => {
    const siglas = new Set(UNIDADES_PADRAO.map((u) => u.sigla));
    expect(PRODUTOS.filter((p) => !siglas.has(p.unidade)).map((p) => p.id)).toEqual([]);
    const doServico = new Set(CADASTROS.servicos.campos.find((c) => c.key === "unidade")!.opcoes!.map((o) => o.value));
    expect(SERVICOS.filter((s) => !doServico.has(s.unidade)).map((s) => s.id)).toEqual([]);
  });
  it("o serviço importado passa na validação do próprio cadastro", () => {
    for (const s of SERVICOS) {
      const r = CADASTROS.servicos.schemaCriar.safeParse({ nome: s.nome, descricao: s.descricao, unidade: s.unidade, categoria: "Instalação", horasPrevistas: s.horas, equipePessoas: s.pessoas });
      expect(r.success, s.id).toBe(true);
    }
  });
  it("cada carga usa o fluido do nome", () => {
    for (const s of SERVICOS.filter((x) => x.categoria === "fluido")) {
      const fluido = /R-\d+A?/.exec(s.nome)![0];
      expect(s.materiais.map((m) => produtoDaBiblioteca(m.produto)!.nome), s.id).toContain(`Fluido refrigerante ${fluido}`);
    }
  });
});

describe("casar com o cadastro da empresa", () => {
  const dreno = servicoDaBiblioteca("corretiva-dreno")!;
  const ex = (id: string, nome: string, ativo = true, origemBiblioteca: string | null = null) => ({ id, nome, ativo, origemBiblioteca });
  it("pela origem, mesmo renomeado e de outra versão; ou pelo nome, sem acento nem maiúscula", () => {
    expect(jaNoCadastro(SERVICOS, [ex("a", "Dreno entupido", true, "corretiva-dreno@7")]).get(dreno.id)).toEqual({ id: "a", situacao: "ativo" });
    expect(jaNoCadastro(SERVICOS, [ex("b", "DESOBSTRUCAO DE DRENO")]).get(dreno.id)).toEqual({ id: "b", situacao: "ativo" });
    expect(jaNoCadastro(SERVICOS, [ex("c", "Outro serviço")]).size).toBe(0);
  });
  it("com um inativo e um ativo, vale o ativo; só inativo aparece como inativo", () => {
    expect(jaNoCadastro(SERVICOS, [ex("a", dreno.nome, false, origemDoItem(dreno.id)), ex("b", dreno.nome)]).get(dreno.id)).toEqual({ id: "b", situacao: "ativo" });
    expect(jaNoCadastro(SERVICOS, [ex("a", dreno.nome, false)]).get(dreno.id)).toEqual({ id: "a", situacao: "inativo" });
  });
  it("os produtos dos serviços, sem repetir; serviço sem material não leva nada", () => {
    expect(produtosDosServicos(["corretiva-dreno", "preventiva-hi-wall-9-12"])).toEqual(["pastilha-bandeja"]);
    expect(produtosDosServicos(["corretiva-diagnostico", "nao-existe"])).toEqual([]);
  });
});

it("tempo e pessoas por extenso", () => {
  expect([0.25, 0.75, 1, 1.5, 3].map(textoTempo)).toEqual(["15 min", "45 min", "1 h", "1 h 30 min", "3 h"]);
  expect([1, 2].map(textoPessoas)).toEqual(["1 pessoa", "2 pessoas"]);
});
