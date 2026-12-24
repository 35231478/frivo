// @vitest-environment happy-dom
/**
 * Link que aparece leva a uma tela que abre. Um registro de outra área (o contrato da conta, a OS da despesa, a ficha
 * do colaborador) aparecia como link também para quem não abre a tela, e a pesquisa sugeria a tela: o clique terminava em
 * "sem permissão". Agora quem não abre vê só o texto; botão de ação some.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { SituacaoEmissao } from "@/components/fiscal/situacao-emissao";
import { ReembolsoDaConta } from "@/components/financeiro/reembolso-conta";
import { telasDaBusca } from "@/lib/busca/telas";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/financeiro",
  useSearchParams: () => new URLSearchParams(),
}));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

type Quem = { permissoes: Permissoes; role: string; somenteLeitura?: boolean };
const CONTADOR: Quem = { permissoes: PRESETS.CONTADOR, role: "OPERADOR", somenteLeitura: true };
const TUDO: Quem = { permissoes: permissoesTotais(), role: "OPERADOR" };
const mostrar = (q: Quem, filho: ReactNode) => act(() => {
  raiz.render(h(ModulosProvider as any, { desligados: [] }, h(PermissoesProvider as any, q, filho)));
});
const links = () => [...caixa.querySelectorAll("a")].map((a) => a.getAttribute("href"));

describe("a tela só mostra link que a pessoa abre", () => {
  const situacao = {
    nivel: "travada", titulo: "Emissão parada", ambiente: "Produção", certificadoAte: null, hrefConfig: "/configuracoes?aba=comercial&secao=dados-fiscais",
    pendencias: [{ id: "certificado", titulo: "Certificado digital", detalhe: "Sem certificado.", estado: "FALTA", trava: true, acao: "Configurar", href: "/configuracoes?aba=comercial&secao=dados-fiscais" }],
  } as any;

  it("Notas fiscais: o contador vê a pendência, sem o Configurar; quem cuida do fiscal continua com ele", () => {
    mostrar(CONTADOR, h(SituacaoEmissao, { s: situacao }));
    expect(caixa.textContent).toContain("Certificado digital");
    expect(links()).toEqual([]);
    mostrar(TUDO, h(SituacaoEmissao, { s: situacao }));
    expect(links()).toEqual(["/configuracoes?aba=comercial&secao=dados-fiscais"]);
  });

  it("Conta do reembolso: o nome do colaborador é link só para quem abre a ficha dele", () => {
    const conta = h(ReembolsoDaConta, { tecnico: { id: "t1", nome: "Bruno Lima" }, tipo: "AVULSO", destino: null, pendentes: true, mostrarInteiro: false });
    mostrar(CONTADOR, conta);
    expect(caixa.textContent).toContain("Bruno Lima");
    expect(caixa.textContent).toContain("ficha do colaborador");
    expect(links()).toEqual([]);
    mostrar(TUDO, conta);
    expect(links()).toEqual(["/colaboradores/t1/editar", "/colaboradores/t1/editar?secao=pagamento"]);
  });

  it("Pesquisar: a tela que não abre não é sugerida", () => {
    const achar = (q: string, quem: Quem) => telasDaBusca(q, quem, null).map((x) => x.rotulo);
    expect(achar("contas a receber", CONTADOR)).toContain("Contas a receber");
    expect(achar("nova receita", CONTADOR)).not.toContain("Nova receita");
    expect(achar("nova despesa", CONTADOR)).not.toContain("Nova despesa");
    for (const q of ["nova receita", "nova despesa"]) expect(achar(q, TUDO)[0].toLowerCase()).toBe(q);
  });
});
