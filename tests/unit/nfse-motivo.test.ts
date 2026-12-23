/**
 * Frente F, item 3a: o motivo da falha da NFS-e aponta onde se corrige (lib/nfse/motivo), e as telas mostram o
 * motivo no topo com os atalhos (components/fiscal/motivo-falha).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areasDoMotivo, atalhosDoMotivo, HREF_DADOS_FISCAIS, HREF_SERVICOS } from "@/lib/nfse/motivo";

const tudo = { clienteId: "cli 1", podeConfigurar: true, podeEditarCliente: true };

describe("atalhos: direto na gaveta de Configurações (sem a página que só redireciona)", () => {
  it("Abrir serviços abre a seção Serviços, não /configuracoes/servicos", () => {
    expect(HREF_SERVICOS).toBe("/configuracoes?aba=operacao&secao=servicos");
  });
});

describe("áreas do motivo", () => {
  it("certificado, prefeitura e configuração → dados fiscais", () => {
    expect(areasDoMotivo("O emissor de NFS-e recusou o certificado: ele está vencido.")).toEqual(["emitente"]);
    expect(areasDoMotivo("Não foi possível identificar os dados de Configurações de Nota Fiscal.")).toEqual(["emitente"]);
    expect(areasDoMotivo("Inscrição municipal do prestador não confere.")).toEqual(["emitente"]);
  });
  it("campos do serviço e do tomador, cada um no seu lugar, na ordem de correção", () => {
    expect(areasDoMotivo("Dados inválidos: servico.cnae (inválido), tomador.endereco.cep (obrigatório)")).toEqual(["servico", "tomador"]);
    expect(areasDoMotivo("Alíquota do ISS diferente da cadastrada na prefeitura")).toEqual(["servico"]);
  });
  it("ISS no município de incidência e IBS/CBS vão direto à seção", () => {
    expect(areasDoMotivo("codigoCidadeIncidencia (obrigatório)")).toEqual(["iss"]);
    expect(areasDoMotivo("ibscbs.classTrib (inválido)")).toContain("ibscbs");
  });
  it("sem palavra conhecida → dados fiscais; vazio → nada", () => {
    expect(areasDoMotivo("A prefeitura está fora do ar.")).toEqual(["emitente"]);
    expect(areasDoMotivo("")).toEqual([]);
    expect(areasDoMotivo(null)).toEqual([]);
  });
});

describe("atalhos do motivo", () => {
  it("os endereços de cada área", () => {
    expect(atalhosDoMotivo("certificado vencido", tudo)).toEqual([{ area: "emitente", rotulo: "Abrir dados fiscais", href: HREF_DADOS_FISCAIS }]);
    expect(atalhosDoMotivo("servico.cnae (inválido); tomador.endereco.cep (obrigatório)", tudo)).toEqual([
      { area: "servico", rotulo: "Abrir serviços", href: HREF_SERVICOS },
      { area: "tomador", rotulo: "Corrigir o cadastro do cliente", href: "/clientes/cli%201/editar" },
    ]);
    expect(atalhosDoMotivo("codigoCidadeIncidencia (obrigatório)", tudo)[0].href).toBe("/financeiro/fiscal#iss-municipios");
    expect(atalhosDoMotivo("ibscbs.classTrib", tudo)[0].href).toBe("/financeiro/fiscal#ibscbs-padrao");
  });
  it("por função: sem configurar, só o do cliente; sem editar cliente, só o da configuração; somente leitura, nada", () => {
    const m = "certificado vencido; tomador.endereco.cep";
    expect(atalhosDoMotivo(m, { ...tudo, podeConfigurar: false }).map((a) => a.area)).toEqual(["tomador"]);
    expect(atalhosDoMotivo(m, { ...tudo, podeEditarCliente: false }).map((a) => a.area)).toEqual(["emitente"]);
    expect(atalhosDoMotivo(m, { clienteId: "c", podeConfigurar: false, podeEditarCliente: false })).toEqual([]);
    expect(atalhosDoMotivo(m, { ...tudo, clienteId: null }).map((a) => a.area)).toEqual(["emitente"]);
  });
  it("no máximo 3 atalhos", () => {
    expect(atalhosDoMotivo("certificado; codigoCidadeIncidencia; ibscbs; servico.cnae; tomador.cep", tudo)).toHaveLength(3);
  });
});

describe("telas", () => {
  const ler = (f: string) => readFileSync(f, "utf8");
  it("tela da nota, cartão da fatura/OS e janela de emissão usam o mesmo motivo com atalhos", () => {
    // A nota da central abre em tela própria (23/12)
    const nota = ler("components/fiscal/visualizar-nota.tsx");
    expect(nota).toContain("<MotivoFalha motivo={n.motivo} clienteId={n.clienteId}");
    const cartao = ler("components/fiscal/nfse-notas.tsx");
    expect(cartao).toContain("<MotivoFalha motivo={n.motivo} clienteId={n.clienteId}");
    // O erro do envio subiu para o topo da janela (antes ficava ao lado dos botões)
    expect(cartao.indexOf("data-erro-emissao")).toBeLessThan(cartao.indexOf("data-pendencias"));
    expect(cartao).not.toContain('{erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}');
  });
  it("o componente decide os atalhos pela função de quem vê", () => {
    const c = ler("components/fiscal/motivo-falha.tsx");
    expect(c).toContain('podeConfigurar: !somenteLeitura && pode("financeiro", "fiscal")');
    expect(c).toContain('podeEditarCliente: !somenteLeitura && pode("clientes", "editar")');
  });
  it("o servidor entrega o cliente da nota e da prévia (o atalho do tomador)", () => {
    expect(ler("lib/nfse/central-server.ts")).toContain("clienteId: n.clienteId,");
    expect(ler("lib/nfse/emissao-server.ts")).toContain("clienteId: p.c.medicao.clienteId },");
  });
});
