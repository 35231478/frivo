// @vitest-environment happy-dom
/**
 * Varredura (Financeiro, portais, relatórios e PDFs), PR 2: portal do cliente.
 *  - POR-01, 02, 07: a data da visita é um dia civil (sem a véspera) e o histórico usa os rótulos do cliente;
 *  - POR-03, 04: o boleto da própria conta; sem boleto, a chave PIX ou o contato da empresa;
 *  - POR-05: o cliente que não exige pedido de compra não vê "Sem permissão";
 *  - POR-06: a Agenda com o mesmo título e número da OS das outras telas;
 *  - POR-10, 15: sem "by Termofrio" na entrada e sem "Frivo" no lugar do nome da empresa;
 *  - POR-23 a 28, 33: subtítulos, seções vazias, nome repetido, textos longos, erro interno, local único.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const P = "app/(portal)/portal/(protegido)/";

let raiz: Root | null = null;
afterEach(() => { act(() => raiz?.unmount()); raiz = null; document.body.innerHTML = ""; });

describe("POR-01, 02 e 07: datas e rótulos da OS", () => {
  it("a previsão gravada à meia-noite UTC é o próprio dia, não a véspera", async () => {
    const { chaveDiaCivil, chaveDiaBR } = await import("@/lib/fuso");
    const previsao = new Date("2026-12-28T00:00:00.000Z");
    expect(chaveDiaBR(previsao)).toBe("2026-12-27");
    expect(chaveDiaCivil(previsao)).toBe("2026-12-28");
  });

  it("Início, equipamentos e Agenda leem a previsão como dia civil", () => {
    // A regra única da visita (portal-visita-da-agenda) lê a previsão como dia civil
    expect(ler("lib/portal/inicio-server.ts")).toContain("visitaParaOCliente(o.atividades, o.previsaoConclusao");
    expect(ler("lib/portal/inicio.ts")).toContain("previsao ? chaveDiaCivil(previsao) : null");
    const eq = ler("lib/portal/equipamentos-server.ts");
    expect(eq).not.toContain("chaveDiaBR");
    // POR-07: o histórico do equipamento com os rótulos do cliente, não os internos da OS
    expect(eq).toContain("estadoParaOCliente(");
    expect(eq).not.toContain("LABELS_STATUS_OS");
    const agenda = ler(P + "agenda/page.tsx");
    // Caçada do portal P-7: a separação Próximas x Atrasadas é a regra de lib/portal/agenda-filtros (dia civil e
    // instante pelo dia de Brasília; testada em portal-agenda-filtros)
    expect(agenda).toContain("osComVisita(");
    expect(ler("lib/portal/agenda-server.ts")).toContain("filtrosDaAgenda(");
    const filtros = ler("lib/portal/agenda-filtros.ts");
    expect(filtros).toContain("hojeDiaCivil(agora)");
    expect(filtros).toContain("previsaoConclusao: hoje");
  });

  it("POR-06: a Agenda usa a regra única do título e o número do chamado", () => {
    const agenda = ler(P + "agenda/page.tsx");
    expect(agenda).toContain("servicoParaOCliente({");
    expect(agenda).toContain("o.chamadoNumero ?? o.numero");
    expect(agenda).not.toContain('o.descricao.split("\\n")[0]');
  });
});

describe("POR-03 e 04: o boleto da conta e o caminho sem boleto", () => {
  it("Faturas usa o boleto da conta e o da medição só quando faltar", () => {
    const s = ler(P + "financeiro/page.tsx");
    // A ordem (conta, depois fatura) e o corte do boleto que não vale mais ficam em boletoParaOCliente
    // (testada em inter-situacao-boleto.test.ts)
    expect(s).toContain("boleto: boletoParaOCliente(b)");
    expect(s).toContain("<BoletoAcoes boletoUrl={b.boleto.url} codigoBarras={b.boleto.codigo}");
    // 01/01: as ações vêm depois do valor, na largura toda (ao lado dele, no celular os botões quebravam em duas linhas)
    expect(s.indexOf("<BoletoAcoes")).toBeGreaterThan(s.indexOf("formatarMoeda(Number(b.valor))"));
  });

  async function montar(props: Record<string, unknown>) {
    const { BoletoAcoes } = await import("@/components/portal/boleto-acoes");
    const div = document.createElement("div"); document.body.appendChild(div);
    await act(async () => { raiz = createRoot(div); raiz.render(createElement(BoletoAcoes, props as any)); });
    return div;
  }

  it("com boleto: baixar e copiar", async () => {
    const div = await montar({ boletoUrl: "https://banco.exemplo/b.pdf", codigoBarras: "3419" });
    expect(div.querySelector("a")!.getAttribute("href")).toBe("https://banco.exemplo/b.pdf");
    expect(div.textContent).toContain("Copiar código");
  });

  it("sem boleto e com PIX: a chave, com o botão de copiar", async () => {
    const div = await montar({ semBoleto: { pix: "financeiro@clima.exemplo", telefone: "6233334444", email: "a@b.c" } });
    expect(div.querySelector("[data-sem-boleto]")!.getAttribute("data-sem-boleto")).toBe("pix");
    expect(div.textContent).toContain("financeiro@clima.exemplo");
    expect(div.textContent).toContain("Copiar chave");
  });

  it("sem boleto e sem PIX: o contato da empresa", async () => {
    const div = await montar({ semBoleto: { pix: null, telefone: "6233334444", email: "contato@clima.exemplo" } });
    expect(div.querySelector('a[href="tel:6233334444"]')!.textContent).toContain("(62) 3333-4444");
    expect(div.querySelector('a[href="mailto:contato@clima.exemplo"]')!.textContent).toContain("contato@clima.exemplo");
    expect(div.textContent).toContain("Boleto indisponível.");
  });

  it("varredura 23/12: Pagar abre a página do boleto (QR do Pix); a cópia que falha mostra o código na tela", async () => {
    const div = await montar({ boletoUrl: "/b.pdf", codigoBarras: "0779", pix: "00020101pix", pagarUrl: "/boleto/tk" });
    const pagar = div.querySelector("[data-pagar-boleto]")!;
    expect(pagar.getAttribute("href")).toBe("/boleto/tk");
    expect(pagar.textContent).toContain("Pagar com Pix ou boleto");
    // Alvos de toque de 44 px no celular
    for (const a of div.querySelectorAll("a,button")) expect(a.className).toContain("min-h-[44px]");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("negado"); } } });
    await act(async () => { (div.querySelector("[data-pix-boleto] button") as HTMLElement).click(); });
    expect(div.querySelector("[data-copiar-a-mao]")!.textContent).toContain("00020101pix");
  });
});

describe("POR-05: pedido de compra sem a falsa falta de permissão", () => {
  it("o cliente que não exige pedido vê o vazio; sem permissão continua SemAcesso", () => {
    const s = ler(P + "pedidos-compra/page.tsx");
    expect(s.indexOf("if (!acesso.exige)")).toBeGreaterThan(-1);
    expect(s.indexOf("if (!acesso.exige)")).toBeLessThan(s.indexOf("if (!acesso.pode) return <SemAcesso />"));
    expect(s).toContain("Nenhum serviço aguardando pedido de compra");
    expect(ler("lib/pedido-cliente/portal-server.ts")).toContain("return { pode: exige && podePedidoNoPortal(user, cliente.comprasEmail), exige, cliente };");
  });
});

describe("POR-10 e 15: a marca do produto não aparece no lugar da empresa", () => {
  it("a entrada do portal sem o \"by Termofrio\"", async () => {
    const { PortalEntrada } = await import("@/components/portal/portal-entrada");
    const h = renderToStaticMarkup(createElement(PortalEntrada, null, "x"));
    expect(h).not.toMatch(/Termofrio/i);
  });

  it("sem nome cadastrado, o nome da empresa fica vazio", () => {
    const s = ler("lib/portal-server.ts");
    expect(s).toContain('empresaNome: empresa ? nomeExibido(empresa) : "",');
    expect(s).toContain("export const getPortalBranding = cache(");
  });
});

describe("POR-23 a 28 e 33: texto, poluição e ação manual", () => {
  it("POR-25: a descrição da conta sem o nome do cliente no fim", async () => {
    const { semNomeDoCliente } = await import("@/lib/portal/descricao");
    expect(semNomeDoCliente("Serviço avulso — Academia Movimento", ["Academia Movimento Ltda", "Academia Movimento"])).toBe("Serviço avulso");
    expect(semNomeDoCliente("Manutenção - academia movimento", ["Academia Movimento"])).toBe("Manutenção");
    // Só o final exato: no meio, ou a descrição inteira, fica como está
    expect(semNomeDoCliente("Academia Movimento — Dezembro", ["Academia Movimento"])).toBe("Academia Movimento — Dezembro");
    expect(semNomeDoCliente("Academia Movimento", ["Academia Movimento"])).toBe("Academia Movimento");
    expect(semNomeDoCliente("Serviço avulso", [null, ""])).toBe("Serviço avulso");
  });

  it("POR-23: sem subtítulos que só descrevem a tela", () => {
    for (const t of ["Visitas previstas e realizadas.", "PMOC, relatórios, ARTs e contratos.", "Situação, avanço e prazo de cada obra.",
      "Descreva o problema. O andamento aparece em Chamados.", "Aprovação de faturas, boletos e pagamentos."]) {
      for (const f of ["agenda", "documentos", "obras", "chamados/novo", "financeiro"]) expect(ler(`${P}${f}/page.tsx`), `${f}: ${t}`).not.toContain(t);
    }
    // O que ajuda de verdade vai para a (i) ao lado do título
    expect(ler(P + "pedidos-compra/page.tsx")).toContain('<PortalTitulo titulo="Pedido de compra" dica=');
  });

  it("POR-25: seções vazias não aparecem em Faturas e Documentos", () => {
    const fin = ler(P + "financeiro/page.tsx");
    expect(fin).toContain("{medicoes.length > 0 && (");
    expect(fin).not.toContain("Nenhuma fatura aguardando aprovação");
    expect(fin).toContain('apoio={pagamentos.length >= 20 ? "últimos 20" : undefined}');
    const doc = ler(P + "documentos/page.tsx");
    expect(doc).not.toContain("Nenhuma ART disponível");
    expect(doc).toContain("(planos.length > 0 || locaisSemPlano.length > 0) && <PmocDoPortal");
  });

  it("POR-24: a definição da urgência na (i), e o bloqueio em uma frase", () => {
    const s = ler("components/portal/chamado-form.tsx");
    expect(s).not.toContain("data-urgencia-definicao");
    expect(s).toContain("<Dica texto={URGENCIA_INFO[u].definicao}");
    expect(s).not.toContain("opcional, ajuda a equipe a priorizar");
  });

  it("POR-27 e 28: portal desligado curto e sem erro interno ao cliente", async () => {
    const { PortalDesligado } = await import("@/components/portal/portal-desligado");
    const h = renderToStaticMarkup(createElement(PortalDesligado, { secao: true }));
    expect(h).toContain("Fale com a empresa pelos canais de sempre.");
    expect(h).not.toContain("não está usando esta parte");
    expect(ler("app/api/portal/chamados/route.ts")).not.toContain("Empresa sem usuário responsável");
  });

  it("POR-33: com um local só, ele já vem escolhido no chamado e na reclamação", () => {
    for (const f of ["components/portal/chamado-form.tsx", "components/portal/reclamacao-form.tsx"]) {
      expect(ler(f), f).toContain('useState(inicial?.unidadeId ?? (unidades.length === 1 ? unidades[0].id : ""))');
    }
  });
});
