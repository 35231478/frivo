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
