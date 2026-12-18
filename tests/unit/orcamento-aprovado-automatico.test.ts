/**
 * Parte 18d: o orçamento aprovado (escritório ou link) gera a OS e a conta a receber sozinho, pelos mesmos
 * caminhos dos botões manuais; o que não der fica anotado e não desfaz a aprovação.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resumoAutomatico } from "@/lib/orcamentos/aprovado";
import { ROTULO_EVENTO } from "@/lib/orcamentos/ciclo";

const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("resumo na linha do tempo", () => {
  it("diz o que nasceu e o que já existia", () => {
    expect(resumoAutomatico({ os: { feito: "criada", numero: "OS-1", id: "a" }, cobranca: { feito: "existente", numero: "MED-2", id: "b" } }))
      .toBe("OS OS-1 gerada · Cobrança MED-2 já existia");
  });
  it("diz por que não gerou", () => {
    expect(resumoAutomatico({ os: { feito: "nao", motivo: "X." }, cobranca: { feito: "nao", motivo: "Y." } }))
      .toBe("OS não gerada: X. · Cobrança não gerada: Y.");
    expect(ROTULO_EVENTO.APROVADO_AUTOMATICO).toBe("Gerado na aprovação");
  });
});

describe("ligação", () => {
  it("as duas aprovações (link do cliente e escritório) chamam a geração depois de gravar", () => {
    const gravou = { "app/api/publico/orcamentos/[token]/aprovar/route.ts": "r.count !== 1", "app/api/orcamentos/[id]/aprovacao-equipe/route.ts": "if (!r.ok)" };
    for (const [f, marca] of Object.entries(gravou)) {
      const s = ler(f);
      expect(s, f).toContain("aoAprovarOrcamento(");
      expect(s.indexOf("aoAprovarOrcamento("), f).toBeGreaterThan(s.indexOf(marca));
    }
  });
  it("usa o gerar-os-server e o faturar-server, sem técnico, e nunca lança", () => {
    const s = ler("lib/orcamentos/aprovado-server.ts");
    expect(s).toContain("gerarOsDoOrcamento(");
    expect(s).toContain("faturarOrcamento(");
    expect(s).toContain("exigir: false");
    expect((s.match(/catch \(e\)/g) ?? []).length).toBe(2);
  });
  it("a OS e a cobrança aparecem nas abas do orçamento", () => {
    const p = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
    expect(p).toContain('data-aba-conteudo="os"');
    expect(p).toContain('data-aba-conteudo="cobranca"');
  });
  it("Configurações desliga cada passo (de fábrica ligados): quem fatura pela OS ou em partes desliga a cobrança", () => {
    const s = ler("lib/orcamentos/aprovado-server.ts");
    expect(s).toContain("const geraOs = cfg?.aprovacaoGeraOs ?? true;");
    expect(s).toContain("const geraCobranca = cfg?.aprovacaoGeraCobranca ?? true;");
    expect(s).toContain('if (!geraCobranca) cobranca = { feito: "nao", motivo: "Desligado em Configurações. Use Faturar." };');
    expect(ler("app/api/configuracoes/route.ts")).toMatch(/aprovacaoGeraOs: z\.boolean\(\)\.optional\(\),\s+aprovacaoGeraCobranca: z\.boolean\(\)\.optional\(\),/);
    // CF-07: os dois passos agora ficam no cartão Orçamentos (Configurações › Orçamentos e propostas)
    const tela = ler("components/config/orcamento-padroes-client.tsx");
    expect(tela).toContain("checked={geraOs} disabled={!podeEditar} onChange={mudou(setGeraOs)}");
    expect(tela).toContain("checked={geraCobranca} disabled={!podeEditar} onChange={mudou(setGeraCobranca)}");
    expect(tela).toContain("aprovacaoGeraOs: geraOs,");
    expect(tela).toContain("aprovacaoGeraCobranca: geraCobranca,");
    expect(ler("components/forms/configuracoes-client.tsx")).not.toContain("aprovacaoGeraOs\")}");
  });
});
