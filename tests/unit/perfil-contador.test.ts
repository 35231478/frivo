/**
 * Acesso e contador, PR 3 — o perfil CONTADOR, somente leitura do financeiro e do fiscal.
 *
 *  - as permissões: o perfil pronto (financeiro e fiscal, sem OS, clientes, orçamentos ou configurações) e o teto dele,
 *    mesmo com mais marcas ligadas na matriz;
 *  - a regra do servidor (lib/acesso/somente-leitura): toda gravação recusada, menos a da própria conta; as telas de
 *    configuração não abrem;
 *  - o middleware REAL com o cookie do contador: POST em API → 403; Meu perfil grava; Configurações → /sem-permissao;
 *  - a sessão: o token de quem virou contador depois do login acaba (a marca nunca fica desatualizada no cookie);
 *  - as notas recebidas abrem para quem tem o fiscal, sem o estoque;
 *  - a tela: com a marca, `pode` só responde "sim" para visualizar, e o Nova ▾ do financeiro some.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import {
  PRESETS, TIPOS_PERFIL_LABEL, limitarAoPerfilPronto, montarPermissoes, moduloDaRota, perfilSomenteLeitura, permissoesDoUsuario,
  podeVerNotasRecebidas, portaoBarra,
} from "@/lib/permissoes";
import {
  CONFIGURACAO_FORA_DA_LEITURA, LIBERADOS_SOMENTE_LEITURA, MENSAGEM_SOMENTE_LEITURA, decisaoSomenteLeitura, emSomenteLeitura,
} from "@/lib/acesso/somente-leitura";
import { acessoAtual, acessoMudou } from "@/lib/acesso/acesso-atual";
import { ACOES_DE_LEITURA, acoesDaLinha } from "@/lib/financeiro/extrato-acoes";
import { acoesDaNota, acoesDeLeitura } from "@/lib/nfse/central";

const SEGREDO = "segredo-de-teste-contador-com-32-caracteres!";
process.env.AUTH_SECRET = SEGREDO;
process.env.AUTH_URL = "http://localhost/api/auth";
const COOKIE = "authjs.session-token";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const CONTADOR = PRESETS.CONTADOR;
/** As ações ligadas de um módulo (as vazias vêm com false) */
const ligadas = (acoes: Record<string, boolean | undefined> | undefined) => Object.keys(acoes ?? {}).filter((a) => acoes![a]).sort();
const contador = { somenteLeitura: true, role: "OPERADOR", permissoes: CONTADOR };

describe("o perfil pronto Contador", () => {
  it("consulta o financeiro e o fiscal; nada de OS, clientes, orçamentos, estoque ou configurações", () => {
    expect(TIPOS_PERFIL_LABEL.CONTADOR).toBe("Contador");
    expect(CONTADOR.financeiro).toMatchObject({ visualizar: true, contasReceber: true, fluxoCaixa: true, fiscal: true });
    for (const m of ["ordens", "clientes", "orcamentos", "estoque", "configuracoes", "equipes"]) {
      expect(Object.values(CONTADOR[m] ?? {}).some(Boolean), m).toBe(false);
    }
    // custo de pessoal, perdas, medições: fora (o contador não decide nem fatura)
    expect(CONTADOR.financeiro?.perdas ?? false).toBe(false);
    expect(CONTADOR.financeiro?.medicoes ?? false).toBe(false);
  });

  it("é somente leitura; os outros tipos não", () => {
    expect(perfilSomenteLeitura("CONTADOR")).toBe(true);
    for (const t of ["ADMINISTRADOR", "FINANCEIRO", "ADMINISTRATIVO", "PERSONALIZADO", null, undefined]) expect(perfilSomenteLeitura(t)).toBe(false);
  });

  it("nunca passa do perfil pronto, mesmo com mais marcas ligadas na matriz", () => {
    const comMais = montarPermissoes({ financeiro: ["visualizar", "fiscal", "perdas"], ordens: ["visualizar"], clientes: ["visualizar"], configuracoes: ["gerenciar"] });
    const p = permissoesDoUsuario({ role: "OPERADOR", perfilAcesso: { tipo: "CONTADOR", ativo: true, permissoes: comMais } });
    expect(ligadas(p.financeiro)).toEqual(["fiscal", "visualizar"]);
    expect(ligadas(p.ordens)).toEqual([]);
    expect(ligadas(p.clientes)).toEqual([]);
    expect(ligadas(p.configuracoes)).toEqual([]);
    expect(ligadas(p.dashboard)).toEqual(["visualizar"]);
    // o mesmo conjunto num perfil personalizado vale como está
    expect(permissoesDoUsuario({ role: "OPERADOR", perfilAcesso: { tipo: "PERSONALIZADO", ativo: true, permissoes: comMais } }).ordens?.visualizar).toBe(true);
  });

  it("limitarAoPerfilPronto só desliga: o que o perfil não marcou continua desligado", () => {
    const p = limitarAoPerfilPronto(montarPermissoes({ financeiro: ["visualizar"] }), CONTADOR);
    expect(ligadas(p.financeiro)).toEqual(["visualizar"]);
  });

  it("o acesso do cadastro traz a marca; mudar a marca muda o acesso (o cookie é regravado)", () => {
    const u = { role: "OPERADOR", perfilAcesso: { tipo: "CONTADOR", nome: "Contador", ativo: true, permissoes: CONTADOR } };
    const atual = acessoAtual(u);
    expect(atual.somenteLeitura).toBe(true);
    expect(acessoAtual({ role: "OPERADOR", perfilAcesso: { ...u.perfilAcesso, tipo: "FINANCEIRO" } }).somenteLeitura).toBe(false);
    expect(acessoMudou({ role: "OPERADOR", permissoes: atual.permissoes, somenteLeitura: true }, atual)).toBe(false);
    expect(acessoMudou({ role: "OPERADOR", permissoes: atual.permissoes }, atual)).toBe(true);
  });
});

describe("a regra do servidor (lib/acesso/somente-leitura)", () => {
  it("toda gravação de quem está em somente leitura é recusada: API em JSON, página em texto", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      expect(decisaoSomenteLeitura("/api/contas-receber/c1", m, contador)).toEqual({ tipo: "grava", api: true });
    }
    expect(decisaoSomenteLeitura("/financeiro/contas-receber", "POST", contador)).toEqual({ tipo: "grava", api: false });
    expect(decisaoSomenteLeitura("/api/contas-receber/c1/boleto/situacao", "POST", contador)).toEqual({ tipo: "grava", api: true });
  });

  it("ler segue normalmente (GET, HEAD, OPTIONS), XML e PDF incluídos", () => {
    for (const m of ["GET", "HEAD", "OPTIONS"]) expect(decisaoSomenteLeitura("/api/fiscal/notas/n1/arquivo", m, contador)).toBeNull();
    expect(decisaoSomenteLeitura("/api/compras/notas/n1/xml", "GET", contador)).toBeNull();
    expect(decisaoSomenteLeitura("/financeiro/extrato", "GET", contador)).toBeNull();
  });

  it("a própria conta grava: perfil, senha, verificação em duas etapas, avisos lidos, push e preferências", () => {
    for (const r of ["/api/perfil", "/api/perfil/senha", "/api/perfil/dois-fatores", "/api/alertas/lidos", "/api/push/inscricao", "/api/preferencias"]) {
      expect(decisaoSomenteLeitura(r, "POST", contador), r).toBeNull();
    }
    expect(LIBERADOS_SOMENTE_LEITURA).toContain("/api/perfil");
    // o prefixo não abre o vizinho de nome parecido
    expect(decisaoSomenteLeitura("/api/perfis-acesso", "POST", contador)).toEqual({ tipo: "grava", api: true });
  });

  it("as telas de configuração não abrem (dados fiscais, perfis de acesso, configurações)", () => {
    for (const r of CONFIGURACAO_FORA_DA_LEITURA) expect(decisaoSomenteLeitura(r, "GET", contador), r).toEqual({ tipo: "configuracao" });
    expect(decisaoSomenteLeitura("/configuracoes/empresa", "GET", contador)).toEqual({ tipo: "configuracao" });
    expect(decisaoSomenteLeitura("/financeiro/fiscalizacao", "GET", contador)).toBeNull();
  });

  it("as telas que só gravam (Nova, Novo, Importar, Editar) não abrem; as de consulta, sim", () => {
    // Varredura 22/12: pelo endereço direto o formulário abria inteiro e só o Salvar dava 403
    for (const r of ["/financeiro/contas-receber/nova", "/financeiro/contas-receber/importar", "/financeiro/contas-pagar/nova",
      "/financeiro/contas-pagar/importar", "/financeiro/contas-pagar/cp1/editar", "/financeiro/contas-financeiras/c1/editar",
      "/financeiro/custo-pessoal/importar", "/clientes/novo", "/equipamentos/novo/foto"]) {
      expect(decisaoSomenteLeitura(r, "GET", contador), r).toEqual({ tipo: "formulario" });
    }
    for (const r of ["/financeiro/contas-receber", "/financeiro/contas-pagar/cp1", "/financeiro/novidades", "/financeiro/relatorios/editaveis", "/api/contas-receber/nova"]) {
      expect(decisaoSomenteLeitura(r, "GET", contador), r).toBeNull();
    }
    expect(decisaoSomenteLeitura("/financeiro/contas-receber/nova", "GET", { somenteLeitura: false })).toBeNull();
  });

  it("quem não está em somente leitura não é tocado", () => {
    for (const u of [null, undefined, {}, { somenteLeitura: false }, { somenteLeitura: "true" }]) {
      expect(emSomenteLeitura(u)).toBe(false);
      expect(decisaoSomenteLeitura("/api/contas-receber", "POST", u)).toBeNull();
      expect(decisaoSomenteLeitura("/configuracoes", "GET", u)).toBeNull();
    }
  });
});

describe("as notas recebidas (NF-e de compra) abrem para o fiscal", () => {
  it("Financeiro › Fiscal vê; Estoque › Visualizar vê; sem os dois, não", () => {
    expect(podeVerNotasRecebidas(CONTADOR, "OPERADOR")).toBe(true);
    expect(podeVerNotasRecebidas(montarPermissoes({ estoque: ["visualizar"] }), "OPERADOR")).toBe(true);
    expect(podeVerNotasRecebidas(montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR")).toBe(false);
    expect(podeVerNotasRecebidas(montarPermissoes({}), "ADMIN")).toBe(true);
  });
  it("o portão do middleware deixa a página de notas conferir sozinha; o resto do estoque continua do Estoque", () => {
    expect(moduloDaRota("/estoque/notas")).toBeNull();
    expect(moduloDaRota("/estoque/notas/n1")).toBeNull();
    expect(moduloDaRota("/estoque")).toBe("estoque");
    expect(portaoBarra("/estoque", CONTADOR, "OPERADOR")).toBe(true);
    expect(portaoBarra("/estoque/notas", CONTADOR, "OPERADOR")).toBe(false);
  });
});

describe("as ações da tela em somente leitura", () => {
  it("o Ações ▾ do extrato fica com o comprovante e os detalhes", () => {
    const todas = acoesDaLinha("p-p1", { receber: true, pagar: true }, { conciliada: true, comprovante: true });
    expect(todas.filter((a) => ACOES_DE_LEITURA.includes(a))).toEqual(["comprovante", "detalhes"]);
  });
  it("a nota de serviço fica com o PDF e o XML; sem reconsultar, reemitir, cancelar nem a origem", () => {
    const base = { status: "CONCLUIDO", temPdf: true, temXml: true, medicaoId: "m1", ordemServicoId: "os1" } as never;
    expect(acoesDeLeitura(acoesDaNota(base))).toEqual({ origem: null, contrato: null, pdf: true, xml: true, reconsultar: false, cancelar: false, reemitir: null, excluir: false, emitir: null, descartarRascunho: false, visualizarAberta: false, excluirAberta: false });
  });
});

describe("a tela: PermissoesProvider com a marca", () => {
  let Provider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;
  let usePermissoes: typeof import("@/components/providers/permissoes-provider").usePermissoes;
  let MenuNovoLancamento: typeof import("@/components/financeiro/menu-novo-lancamento").MenuNovoLancamento;
  beforeAll(async () => {
    ({ PermissoesProvider: Provider, usePermissoes } = await import("@/components/providers/permissoes-provider"));
    ({ MenuNovoLancamento } = await import("@/components/financeiro/menu-novo-lancamento"));
  });
  const render = (somenteLeitura: boolean, filho: React.ReactElement) =>
    renderToStaticMarkup(createElement(Provider, { role: "OPERADOR", permissoes: CONTADOR, somenteLeitura, children: filho }));

  it("pode() só diz sim para visualizar; podeVer() segue o perfil", () => {
    let lido: ReturnType<typeof usePermissoes> | null = null;
    const Espiao = () => { lido = usePermissoes(); return null; };
    render(true, createElement(Espiao));
    expect(lido!.somenteLeitura).toBe(true);
    expect(lido!.pode("financeiro")).toBe(true);
    expect(lido!.pode("financeiro", "contasReceber")).toBe(false);
    expect(lido!.pode("financeiro", "fluxoCaixa")).toBe(false);
    expect(lido!.podeVer("financeiro", "fluxoCaixa")).toBe(true);
    render(false, createElement(Espiao));
    expect(lido!.pode("financeiro", "contasReceber")).toBe(true);
  });

  it("o Nova ▾ (receita, despesa, transferência) some em somente leitura", () => {
    const menu = createElement(MenuNovoLancamento, { podeReceber: true, onTransferencia: () => {} });
    expect(render(false, menu)).toContain("data-nova");
    expect(render(true, menu)).toBe("");
  });
});

describe("o middleware real com o cookie do contador", () => {
  let middleware: (req: NextRequest, ev: unknown) => Promise<Response>;
  beforeAll(async () => { middleware = (await import("@/middleware")).default as never; });
  const cookie = async (extra: Record<string, unknown> = {}) => `${COOKIE}=${await encode({
    salt: COOKIE, secret: SEGREDO,
    token: { sub: "uC", id: "uC", name: "Renata", email: "renata@contabil.exemplo", empresaId: "e1", role: "OPERADOR", permissoes: CONTADOR, somenteLeitura: true, ...extra },
  })}`;
  const pedido = async (caminho: string, metodo = "GET", extra?: Record<string, unknown>) =>
    middleware(new NextRequest(`http://localhost${caminho}`, { method: metodo, headers: { cookie: await cookie(extra) } }), {});

  it("POST numa API do financeiro: 403 com a mensagem", async () => {
    const res = await pedido("/api/contas-receber", "POST");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ erro: MENSAGEM_SOMENTE_LEITURA });
    expect((await pedido("/api/contas-pagar/c1", "DELETE")).status).toBe(403);
  });

  it("a própria conta grava (Meu perfil) e ler segue", async () => {
    expect((await pedido("/api/perfil/senha", "POST")).status).not.toBe(403);
    expect((await pedido("/api/contas-receber", "GET")).status).not.toBe(403);
  });

  it("Configurações e Dados fiscais mandam para /sem-permissao, sem volta (sem o `de`, que faria ciclo)", async () => {
    for (const r of ["/configuracoes", "/financeiro/fiscal", "/perfis-acesso"]) {
      const res = await pedido(r);
      expect(res.status, r).toBeGreaterThanOrEqual(300);
      expect(res.status, r).toBeLessThan(400);
      expect(new URL(res.headers.get("location")!).pathname, r).toBe("/sem-permissao");
      expect(new URL(res.headers.get("location")!).searchParams.get("de"), r).toBeNull();
    }
  });

  it("o mesmo POST de quem não é somente leitura passa pelo middleware (a rota confere a permissão)", async () => {
    expect((await pedido("/api/contas-receber", "POST", { somenteLeitura: false })).status).not.toBe(403);
  });
});
