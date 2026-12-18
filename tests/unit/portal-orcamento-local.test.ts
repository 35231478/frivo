/**
 * Acessos por local (#607, item f; PC2-17): o orçamento do local, sem banco.
 *  - no Início, o Usuário de local que aprova o orçamento do local vê o valor dele (e só o do orçamento);
 *  - no escritório, o histórico do orçamento diz com que acesso do portal ele foi aprovado;
 *  - a chave "Aprovar orçamento do local" fica na aba Portal da ficha, separada dos acessos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { itensAguardando, type DadosAguardando } from "@/lib/portal/inicio";
import { marcosCiclo } from "@/lib/orcamentos/ciclo";

const ler = (rel: string) => readFileSync(join(__dirname, "../..", rel), "utf8");
const vazio: DadosAguardando = { verValores: false, orcamentos: [], faturasAprovar: [], podeAprovarFaturas: false, faturasAbertas: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [] };
const orcamento = { id: "o1", codigo: "ORC-1", nome: "Split da sala 12", proposta: false, total: 952.4, validade: null, href: "/orcamento/t1" };

describe("Início: o valor do orçamento para quem o aprova", () => {
  it("sem 'ver valores', o orçamento vem sem valor (como sempre foi)", () => {
    expect(itensAguardando({ ...vazio, orcamentos: [orcamento] })[0].valor).toBeNull();
  });

  it("o Usuário de local que aprova vê o valor do orçamento, e não o de mais nada", () => {
    const itens = itensAguardando({ ...vazio, verValoresOrcamentos: true, orcamentos: [orcamento], faturasAprovar: [{ id: "m1", mes: 11, ano: 2026, valor: 2450 }] });
    expect(itens.find((i) => i.tipo === "orcamento")?.valor).toMatch(/952,40/);
    expect(itens.find((i) => i.tipo === "fatura-aprovar")?.valor).toBeNull();
  });
});

describe("Escritório: o histórico diz com que acesso do portal o orçamento foi aprovado", () => {
  const aprovado = { status: "APROVADO", assinadoEm: "2026-12-17T14:00:00Z", assinadoPor: "Rui Costa", aprovadoIp: "200.1.2.3" };

  it("pelo portal: o nome de quem estava logado, entre quem assinou e o IP", () => {
    const m = marcosCiclo({ ...aprovado, aprovadoPeloPortal: "Rui Costa" }).find((x) => x.etapa === "APROVADO");
    expect(m?.detalhe).toBe("Rui Costa · pelo portal, acesso de Rui Costa · IP 200.1.2.3");
  });

  it("sem login: como sempre foi", () => {
    expect(marcosCiclo(aprovado).find((x) => x.etapa === "APROVADO")?.detalhe).toBe("Rui Costa · IP 200.1.2.3");
  });
});

describe("Aba Portal: a chave 'Aprovar orçamento do local'", () => {
  it("fica na ficha do cliente, numa rota só dela, desligada até a empresa ligar", () => {
    expect(ler("components/forms/cliente-form.tsx")).toContain('<PortalOrcamentoLocal clienteId={initialData!.id} ativo={aba === "portal"} />');
    const chave = ler("components/forms/portal-orcamento-local.tsx");
    expect(chave).toContain("/api/clientes/${clienteId}/portal-orcamento-local");
    expect(chave).toContain('label="Aprovar orçamento do local"');
    expect(ler("prisma/schema.prisma")).toContain('portalLocalAprovaOrcamento Boolean @default(false) @map("portal_local_aprova_orcamento")');
  });

  it("o link público só anota quem aprovou: não depende da chave nem barra a aprovação", () => {
    const rota = ler("app/api/publico/orcamentos/[token]/aprovar/route.ts");
    expect(rota).toContain("const aprovadoPorContatoId = await contatoQueAprovou(sessaoPortal?.user, orcamento);");
    expect(rota).not.toContain("localAprovaOrcamento");
  });
});
