/**
 * Auditoria de padrão Field (A7): o veículo abre por cima da lista, como no Field e como em Colaboradores.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const ler = (p: string) => readFileSync(p, "utf8");
const V = "app/(dashboard)/veiculos";

describe("veículo por cima da lista", () => {
  it("a lista tem a camada e a rota interceptada do veículo", () => {
    expect(ler(`${V}/layout.tsx`)).toContain("{camada}");
    expect(ler(`${V}/layout.tsx`)).toContain("data-lista-sob-painel");
    expect(ler(`${V}/@camada/(.)[id]/editar/page.tsx`)).toContain("<SobreLista>");
    expect(ler(`${V}/@camada/[id]/editar/page.tsx`)).toContain("<VeiculosPage");
    for (const f of ["page.tsx", "default.tsx", "novo/page.tsx", "checklist/page.tsx"]) expect(existsSync(`${V}/@camada/${f}`), f).toBe(true);
  });

  it("a ficha vem no painel, com o X no topo e o Inativar dela", () => {
    const pagina = ler(`${V}/[id]/editar/page.tsx`);
    expect(pagina).toContain('<PainelSobreLista titulo={`Veículo ${veiculo.placa}`} rotaLista="/veiculos">');
    expect(pagina).toContain("<CabecalhoVeiculo");
    const topo = ler("components/veiculos/cabecalho-veiculo.tsx");
    expect(topo).toContain("data-fechar-veiculo");
    expect(topo).toContain("<InativarRegistro");
  });

  it("salvar e Cancelar fecham o painel e voltam à lista", () => {
    const form = ler("components/forms/veiculo-form.tsx");
    expect(form).toContain('if (painel) painel.fechar(); else router.push("/veiculos");');
    // O Cancelar do cadastro novo (o da barra fixa e o do rodapé da tela cheia) e o da edição
    expect(form.match(/painel \? painel\.fechar\(\) : router\.back\(\)/g)).toHaveLength(3);
  });
});

describe("a janela do veículo e do colaborador, como as outras do Field", () => {
  it("o X fica no alto à direita também no celular, fora da linha das ações", () => {
    for (const [f, acoes, x] of [["components/veiculos/cabecalho-veiculo.tsx", "data-acoes-veiculo-topo", "data-fechar-veiculo"], ["components/colaborador/cabecalho-colaborador.tsx", "data-acoes-colaborador-topo", "data-fechar-colaborador"]]) {
      const s = ler(f);
      expect(s, f).toMatch(new RegExp(`order-3 w-full sm:order-2 sm:w-auto" ${acoes}`));
      expect(s.slice(s.indexOf(x), s.indexOf(x) + 80), f).toContain("order-2 sm:order-3");
    }
  });

  it("o Salvar fica preso no pé do painel, com o aviso de erro ao lado no veículo", () => {
    for (const f of ["components/forms/veiculo-form.tsx", "components/forms/colaborador-form.tsx"]) expect(ler(f), f).toContain('painel ? RODAPE_DO_PAINEL : "pt-1"');
    const v = ler("components/forms/veiculo-form.tsx");
    expect(v.slice(v.indexOf("data-rodape-veiculo"), v.indexOf("data-salvar-veiculo"))).toContain('role="alert"');
  });
});

describe("aproveitamento da tela (auditoria Field, lote 3)", () => {
  it("veículo: na Identificação os dados vêm antes do leitor do CRLV e das fotos (a primeira linha visível sem rolar)", async () => {
    const { readFileSync } = await import("node:fs");
    const s = readFileSync("components/forms/veiculo-form.tsx", "utf8");
    const aba = s.slice(s.indexOf("{/* ABA 1 — Identificação */}"), s.indexOf("{/* ABA 2 — Responsável */}"));
    expect(aba.indexOf('title="Dados do veículo"')).toBeGreaterThan(-1);
    expect(aba.indexOf('title="Dados do veículo"')).toBeLessThan(aba.indexOf("<CrlvPorFoto"));
    expect(aba.indexOf("<CrlvPorFoto")).toBeLessThan(aba.indexOf("<PedirFotosVeiculo"));
    expect(aba.indexOf("<PedirFotosVeiculo")).toBeLessThan(aba.indexOf('title="Fotos do veículo"'));
  });

  it("orçamento: o Compras sem pedidos é uma linha só (sem o cartão vazio)", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("app/(dashboard)/orcamentos/[id]/page.tsx", "utf8")).toContain("<ComprasSecao orcamentoId={orcamento.id} semVazio />");
    expect(readFileSync("components/compras/compras-secao.tsx", "utf8")).toMatch(/semVazio \? null : <PrimeiraVez compacto frase="Nenhum pedido de compra\." \/>/);
  });
});
