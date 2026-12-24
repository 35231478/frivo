/**
 * Loja de Módulos — PR 10, as regras puras do Portal do cliente e as portas que perguntam ao módulo (um jeito só):
 * o catálogo, as permissões efetivas do contato, o menu do portal, as rotas de /api/portal, a rotina do lembrete e
 * o que NÃO pergunta (os links públicos por token, o "definir senha" do link já enviado).
 */
import { describe, expect, it } from "vitest";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { moduloCatalogo, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { MODULOS_NO_PORTAL, permissoesComModulos, type ModulosDoPortal } from "@/lib/portal/modulos-server";
import { PortalDesligado } from "@/components/portal/portal-desligado";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.resolve(RAIZ, arq), "utf8");
const tudoLigado = Object.fromEntries(MODULOS_NO_PORTAL.map((m) => [m, true])) as ModulosDoPortal;

describe("o que o Portal do cliente é no catálogo", () => {
  it("tem gate, não depende de ninguém e não reivindica permissão da equipe", () => {
    const m = moduloCatalogo("portal")!;
    expect(m.gateAtivo).toBe(true);
    expect(m.dependeDe ?? []).toEqual([]);
    expect(m.permissoes).toEqual([]);
    // desligado, a matriz de Perfis da equipe não perde nada (o contato tem as permissões dele)
    for (const [mod, a] of [["clientes", "editar"], ["ordens", "visualizar"]] as const) {
      expect(permissaoDeModuloDesligado(new Set(["portal"]), mod, a)).toBe(false);
    }
  });

  it("o portal pergunta pelos módulos das seções que ele mostra", () => {
    expect([...MODULOS_NO_PORTAL].sort()).toEqual(["contratos", "equipamentos", "financeiro", "orcamentos", "pmoc", "portal", "qrcodes"]);
  });
});

describe("as permissões efetivas do contato", () => {
  const todas = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true };

  it("tudo ligado: as mesmas que o escritório concedeu", () => {
    expect(permissoesComModulos(todas, tudoLigado)).toEqual(todas);
  });

  it("Financeiro desligado tira faturas, boletos e aprovação de medição; Equipamentos tira os equipamentos", () => {
    expect(permissoesComModulos(todas, { ...tudoLigado, financeiro: false })).toEqual({ ...todas, verFinanceiro: false, verBoletos: false, aprovarMedicoes: false });
    expect(permissoesComModulos(todas, { ...tudoLigado, equipamentos: false })).toEqual({ ...todas, verEquipamentos: false });
  });

  it("nunca CONCEDE o que não foi dado e não muda o objeto original", () => {
    const so = { verOS: true };
    expect(permissoesComModulos(so, { ...tudoLigado, financeiro: false })).toEqual({ verOS: true });
    expect(permissoesComModulos(null, tudoLigado)).toEqual({});
    const original = { ...todas };
    permissoesComModulos(original, { ...tudoLigado, financeiro: false });
    expect(original).toEqual(todas);
  });
});

describe("a mensagem", () => {
  it("portal inteiro × uma seção, sem jargão e dizendo que o histórico continua", () => {
    const inteiro = renderToStaticMarkup(createElement(PortalDesligado));
    expect(inteiro).toContain('data-portal-desligado="portal"');
    expect(inteiro).toContain("O histórico continua guardado.");
    expect(inteiro).not.toMatch(/módulo|Loja/i);
    const secao = renderToStaticMarkup(createElement(PortalDesligado, { secao: true }));
    expect(secao).toContain('data-portal-desligado="secao"');
    expect(secao).toContain("Esta seção não está disponível.");
  });
});

describe("as portas perguntam ao módulo (um jeito só)", () => {
  it("toda rota de /api/portal tem a guarda — menos o pedido de link e o definir senha (públicos, por e-mail/token)", () => {
    const rotas = globSync("app/api/portal/**/route.ts", { cwd: RAIZ });
    expect(rotas.length).toBeGreaterThan(8);
    const semGuarda = rotas.filter((r) => !/exigirPortalNaApi|guardaPortalDocumentos|guardaPortalObras|portaDasPessoas/.test(ler(r)));
    // Pessoas no portal (#607, item c): a porta das rotas pergunta ao módulo antes do papel
    expect(ler("lib/portal/pessoas-api.ts")).toContain("exigirPortalNaApi(sessao.user.empresaId)");
    expect(semGuarda.sort()).toEqual(["app/api/portal/definir-senha/novo-convite/route.ts", "app/api/portal/definir-senha/route.ts", "app/api/portal/esqueci-senha/route.ts"]);
    // o pedido de link não manda nada com o portal desligado (lá dentro, por contato e empresa)
    expect(ler("lib/portal/recuperacao.ts")).toContain('if (!(await temModulo(c.empresaId, "portal"))) continue;');
  });

  it("as guardas do PMOC e das obras olham o portal (e o PMOC, o dele)", () => {
    // Rodada 3 (PR 3): a guarda leva o módulo da rota (o PMOC por padrão; o relatório do contrato pede "contratos")
    expect(ler("lib/pmoc-portal-rotas.ts")).toContain('modulo: "pmoc" | "contratos" = "pmoc"');
    expect(ler("lib/pmoc-portal-rotas.ts")).toContain("exigirPortalNaApi(sessao.user.empresaId, modulo)");
    expect(ler("app/api/portal/contratos/[id]/relatorio-mensal/route.ts")).toContain('guardaPortalDocumentos("contratos")');
    expect(ler("lib/projetos/portal-server.ts")).toContain("exigirPortalNaApi(");
    expect(ler("lib/projetos/portal-server.ts")).toContain("permissoesComModulos(");
  });

  it.each([
    ["app/(portal)/portal/(protegido)/layout.tsx", "{modulos.portal ? children : <PortalDesligado />}"],
    ["app/(portal)/portal/(protegido)/financeiro/page.tsx", 'temModulo(user.empresaId, "financeiro")'],
    ["app/(portal)/portal/(protegido)/dashboard/page.tsx", "permissoesComModulos(user.permissoes, modulos)"],
    ["app/api/portal/chamados/route.ts", 'if (d.equipamentoId && !(await temModulo(empresaId, "equipamentos"))) d.equipamentoId = undefined;'],
    ["lib/pedido-cliente/lembretes-server.ts", 'if (!(await temModulo(empresaId, "portal"))) return false;'],
    ["lib/pedido-cliente/recusa-email-server.ts", '(await temModulo(empresaId, "portal")) ? linkDoPortal('],
    ["app/api/clientes/[id]/contatos/[contatoId]/acesso-portal/route.ts", 'exigirModuloNaApi(empresaId, "portal")'],
    ["components/forms/cliente-form.tsx", '!temModulo("portal")'],
  ])("%s", (arq, trecho) => {
    expect(ler(arq)).toContain(trecho);
  });

  it("o menu do portal tira o item do módulo desligado, e com o portal desligado não mostra nenhum", () => {
    const shell = ler("components/portal/portal-shell.tsx");
    expect(shell).toContain('modulos.portal === false ? []');
    expect(shell).toMatch(/modulo: "financeiro"/);
    expect(shell).toMatch(/modulo: "equipamentos"/);
  });

  it("os links públicos por token NÃO são o portal: continuam abrindo com ele desligado", () => {
    const publicos = globSync("app/api/{qr,publico}/**/route.ts", { cwd: RAIZ });
    expect(publicos.length).toBeGreaterThan(2);
    for (const r of publicos) expect(ler(r), r).not.toMatch(/exigirPortalNaApi|modulosDoPortal/);
    expect(ler("app/api/portal/definir-senha/route.ts")).not.toMatch(/temModulo|exigirModulo/);
  });
});
