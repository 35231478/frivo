// @vitest-environment happy-dom
/**
 * A13 — primeiro acesso guiado, com o app de verdade (AppTecnico, o banco do aparelho via fake-indexeddb, o motor real):
 *  - o guia abre no Meu dia só com o que falta (obrigatórios primeiro), sem a barra de baixo, com as saídas das travas;
 *  - NÃO INTERROMPE: com atividade em andamento ele não abre; fora do Meu dia também não;
 *  - "Está tudo certo", "Avisar o escritório" (a mensagem vai no chat, pela fila sem OS) e a ciência da LGPD viram
 *    gravações da fila; "Agora não" tira o recomendado (P-02: o cartão dos primeiros dias saiu do Meu dia);
 *  - o Perfil mostra a linha com o que falta e a tela com a situação de cada item; tocar abre o passo;
 *  - empresa com o guia desligado: nem guia nem linha no Perfil; Pix só para quem tem comissão ou reembolso.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CHAVE_PRIMEIROS_DIAS } from "@/lib/tecnico/primeiros-dias";
import {
  CHAVE_PRIMEIRO_ACESSO, REGRAS_PRIMEIRO_ACESSO_PADRAO, mensagemAoEscritorio, textoLgpd, versaoLgpd, type PrimeiroAcessoServidor,
} from "@/lib/tecnico/primeiro-acesso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null, redimensionar: async () => "data:image/jpeg;base64,AAAA" }));

const MEIO_DIA = Date.parse("2027-01-04T15:00:00.000Z"); // segunda, 12:00 em Brasília
const HOJE = "2027-01-04";
const EM_ANDAMENTO = {
  atividadeId: "a1", osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: null,
  duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: "Loja Centro", endereco: "Rua Exemplo, 1", rota: null, descricao: "", equipamentos: 0, atendidos: 0, adicionais: 0,
  pausa: null, local: { chave: "e:loja", nome: "Loja Centro" },
};
const SERVIDOR: PrimeiroAcessoServidor = { dados: false, lgpdVersao: null, pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };
const DADOS = [{ rotulo: "Nome", valor: "Carlos Exemplo" }, { rotulo: "CPF", valor: "000.000.000-00" }, { rotulo: "Celular", valor: "" }];

let atividades: unknown[] = [];
let enviadas: any[] = [];
const COM_PIX = { destino: { tipo: "PIX" }, resumo: "Pix · e-mail c***@exemplo.test" };
let pagamento: unknown = COM_PIX;
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades, anteriores: [] });
  if (url === "/api/tecnico/primeiro-acesso") return json({ dados: DADOS });
  if (url === "/api/tecnico/pagamento") return json(pagamento);
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  atividades = []; enviadas = []; pagamento = COM_PIX; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  // Sem GPS e sem câmera neste "aparelho": os dois itens ficam indisponíveis (não entram no guia)
  Object.defineProperty(window.navigator, "geolocation", { configurable: true, value: undefined });
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.useRealTimers();
});

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 200; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(3); };
async function digitar(el: HTMLElement | null, valor: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const passo = () => $("[data-guia-primeiro-acesso]")?.getAttribute("data-passo") ?? null;
const primeiroAcessoEnviado = () => enviadas.filter((o) => o.tipo === "primeiroAcesso");

async function abrirApp({ config = {}, servidor = SERVIDOR, esperarPor, extra = {} }: { extra?: Record<string, unknown>; config?: Partial<ConfigApp>; servidor?: PrimeiroAcessoServidor | null; esperarPor?: () => boolean } = {}) {
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true, ...extra };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos),
      createElement(AppTecnico, { usuario, config: { ...CONFIG_APP_PADRAO, ...config }, perfilInicial: {} as any, primeiroAcesso: servidor })));
  });
  await ate(esperarPor ?? (() => !!$("[data-guia-primeiro-acesso]") || !!$("[data-nav]")), "o app abrir");
  await esperar(6);
}

describe("A13 — o guia no Meu dia", () => {
  it("abre só com o que falta, em ordem, sem a barra de baixo e com as saídas das travas; cada passo vira gravação da fila", async () => {
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    // falta: instalar (sempre o primeiro); dados, LGPD (obrigatórios); foto (recomendado). Assinatura feita; GPS, câmera
    // e notificações indisponíveis
    expect(passo()).toBe("instalar");
    expect(texto($("[data-contador-guia]"))).toBe("1 de 4");
    await clicar($("[data-agora-nao]"));
    await ate(() => passo() === "dados", "o passo dos dados");
    expect(document.querySelectorAll("[data-nav]")).toHaveLength(0);
    expect($("[data-saidas-trava]")).toBeTruthy();
    expect($("[data-agora-nao]")).toBeNull(); // obrigatório não tem "Agora não"
    // conferir os dados: só leitura (o que a API mandou), sem campo de edição
    await ate(() => !!$("[data-dados-conferir]"), "os dados");
    expect(texto($("[data-linha-conferir='Nome']"))).toContain("Carlos Exemplo");
    expect(texto($("[data-linha-conferir='Celular']"))).toContain("Não informado");
    expect($("[data-passo-conferir] input")).toBeNull();
    await clicar($("[data-esta-certo]"));
    await ate(() => passo() === "lgpd", "o passo da LGPD");
    expect(texto($("[data-contador-guia]"))).toBe("3 de 4");
    expect(texto(document.body)).not.toContain("Conferido."); // o aviso cobria o título do passo seguinte
    await ate(() => primeiroAcessoEnviado().length === 1, "o registro dos dados subir");
    expect(primeiroAcessoEnviado()[0]).toMatchObject({ atividadeId: "sem-os", dados: { item: "DADOS", resultado: "CONFERIDO" } });

    // LGPD: as linhas do que o app usa; Confirmar só depois de "Li e estou ciente"; o texto lido vai junto
    expect(texto($("[data-linha-lgpd='Quem usa']"))).toContain("Clima Exemplo");
    expect(($("[data-confirmar-lgpd]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-li-ciente] input"));
    expect(($("[data-confirmar-lgpd]") as HTMLButtonElement).disabled).toBe(false);
    await clicar($("[data-confirmar-lgpd]"));
    await ate(() => passo() === "foto", "o passo da foto");
    await ate(() => primeiroAcessoEnviado().length === 2, "a ciência subir");
    const entrada = { empresa: "Clima Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null };
    expect(primeiroAcessoEnviado()[1].dados).toMatchObject({ item: "LGPD", resultado: "CIENTE", versao: versaoLgpd(textoLgpd(entrada)), texto: textoLgpd(entrada) });

    // recomendados: "Agora não" tira do guia; acabou, o Meu dia volta com a barra
    expect(texto($("[data-contador-guia]"))).toBe("4 de 4");
    await clicar($("[data-agora-nao]"));
    await ate(() => !$("[data-guia-primeiro-acesso]") && !!$("[data-nav='dia']"), "o Meu dia de volta");

    // o aparelho guardou; P-02: o cartão dos primeiros dias saiu do Meu dia e o "Agora não" não grava mais nada para ele
    const banco = await BancoTecnico.abrir("uT");
    const g = await banco.ler<any>(CHAVE_PRIMEIRO_ACESSO);
    expect(g.dispensados.sort()).toEqual(["foto", "instalar"]);
    expect(g.lgpdVersao).toBe(versaoLgpd(textoLgpd(entrada)));
    expect(await banco.ler<any>(CHAVE_PRIMEIROS_DIAS)).toBeNull();
    banco.fechar();
  });

  it("QA-14: o total do contador não muda no meio — fechar e abrir o app no passo 2 continua '2 de 4'; terminado, o total sai do aparelho", async () => {
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    expect(texto($("[data-contador-guia]"))).toBe("1 de 4");
    await clicar($("[data-agora-nao]"));
    await ate(() => passo() === "dados" && !!$("[data-esta-certo]"), "o passo dos dados");
    expect(texto($("[data-contador-guia]"))).toBe("2 de 4");
    // o app fecha e abre (outra montagem do guia): antes recomeçava em "1 de 3"
    act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    expect(passo()).toBe("dados");
    expect(texto($("[data-contador-guia]"))).toBe("2 de 4");
    await ate(() => !!$("[data-esta-certo]"), "os dados");
    await clicar($("[data-esta-certo]"));
    await ate(() => passo() === "lgpd", "o passo da LGPD");
    await clicar($("[data-li-ciente] input"));
    await clicar($("[data-confirmar-lgpd]"));
    await ate(() => passo() === "foto", "o passo da foto");
    expect(texto($("[data-contador-guia]"))).toBe("4 de 4");
    await clicar($("[data-agora-nao]"));
    await ate(() => !$("[data-guia-primeiro-acesso]") && !!$("[data-nav='dia']"), "o Meu dia de volta");
    await esperar(4);
    const banco = await BancoTecnico.abrir("uT");
    expect((await banco.ler<any>(CHAVE_PRIMEIRO_ACESSO)).totalGuia).toBeUndefined();
    banco.fechar();
  });

  it("abrir de novo com tudo feito no aparelho (a página ainda sem o registro do servidor): o guia não volta", async () => {
    const banco = await BancoTecnico.abrir("uT");
    const entrada = { empresa: "Clima Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null };
    await banco.gravar(CHAVE_PRIMEIRO_ACESSO, { dados: MEIO_DIA, lgpdVersao: versaoLgpd(textoLgpd(entrada)), dispensados: ["instalar", "foto"] });
    banco.fechar();
    await abrirApp({ esperarPor: () => !!$("[data-nav='dia']") });
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
  });

  it("a empresa mudou o texto da LGPD (ligou o mapa): a ciência é pedida de novo, só ela", async () => {
    const banco = await BancoTecnico.abrir("uT");
    const antes = { empresa: "Clima Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null };
    await banco.gravar(CHAVE_PRIMEIRO_ACESSO, { dispensados: ["instalar", "foto"] });
    banco.fechar();
    await abrirApp({ config: { rastrearLocalizacao: true }, servidor: { ...SERVIDOR, dados: true, lgpdVersao: versaoLgpd(textoLgpd(antes)) }, esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    expect(passo()).toBe("lgpd");
    expect(texto($("[data-contador-guia]"))).toBe("1 de 1");
    expect(texto($("[data-linha-lgpd='Localização']"))).toContain("mapa da equipe");
  });

  it("quem cadastra a equipe corrige a própria ficha: o passo leva a ela, sem avisar o escritório", async () => {
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]"), extra: { escritorio: { cobrar: true, ficha: "/colaboradores/t1/editar" } } });
    await ate(() => passo() === "instalar", "instalar antes"); await clicar($("[data-agora-nao]"));
    await ate(() => !!$("[data-dados-conferir]"), "os dados");
    expect($("[data-corrigir-na-ficha]")!.getAttribute("href")).toBe("/colaboradores/t1/editar");
    expect($("[data-avisar-escritorio]")).toBeNull();
    expect($("[data-esta-certo]")).toBeTruthy();
  });

  it("Perfil: a volta para o escritório só para quem trabalha nele", async () => {
    window.history.replaceState(null, "", "/tecnico?ver=perfil");
    await abrirApp({ servidor: null, esperarPor: () => !!$("[data-faixa-perfil]"), extra: { escritorio: { cobrar: true, ficha: null } } });
    expect($("[data-linha-perfil='escritorio']")!.getAttribute("href")).toBe("/dashboard");
    act(() => root!.unmount()); caixa.remove();
    await abrirApp({ servidor: null, esperarPor: () => !!$("[data-faixa-perfil]") });
    expect($("[data-linha-perfil='escritorio']")).toBeNull();
  });

  it("Avisar o escritório: a mensagem vai no chat (fila sem OS) e o registro diz que avisou", async () => {
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    await ate(() => passo() === "instalar", "instalar antes"); await clicar($("[data-agora-nao]"));
    await ate(() => !!$("[data-dados-conferir]"), "os dados");
    await clicar($("[data-avisar-escritorio]"));
    await clicar($("[data-enviar-aviso]"));
    expect(texto($("[data-erro-passo]"))).toBe("Escreva o que precisa ser corrigido.");
    await digitar($("[data-texto-aviso]"), "O celular mudou");
    await clicar($("[data-enviar-aviso]"));
    await ate(() => passo() === "lgpd", "o próximo passo");
    await ate(() => primeiroAcessoEnviado().length === 1, "o envio");
    const comentario = enviadas.find((o) => o.tipo === "comentario");
    expect(comentario).toMatchObject({ atividadeId: "sem-os", dados: { texto: mensagemAoEscritorio("DADOS", "O celular mudou") } });
    expect(primeiroAcessoEnviado()[0].dados).toMatchObject({ item: "DADOS", resultado: "AVISOU", texto: "O celular mudou" });
  });

  it("Varredura g1-33: Pix sem dados cadastrados: 'Avisar o escritório' envia na hora o recado pronto, sem o campo", async () => {
    pagamento = { destino: null, resumo: null };
    const entrada = { empresa: "Clima Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: true, pix: true, textoEmpresa: null };
    const banco = await BancoTecnico.abrir("uT");
    await banco.gravar(CHAVE_PRIMEIRO_ACESSO, { dispensados: ["instalar", "foto"] });
    banco.fechar();
    await abrirApp({ servidor: { ...SERVIDOR, dados: true, pixAplica: true, lgpdVersao: versaoLgpd(textoLgpd(entrada)) }, esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    expect(passo()).toBe("pix");
    await ate(() => !!$("[data-sem-dados-pagamento]"), "sem dados");
    expect(texto($("[data-sem-dados-pagamento]"))).toBe("Nenhum dado de pagamento");
    expect($("[data-falar-escritorio-pagamento]")).toBeNull();
    expect($("[data-esta-certo]")).toBeNull();
    await clicar($("[data-avisar-escritorio]"));
    expect($("[data-texto-aviso]")).toBeNull();
    await ate(() => primeiroAcessoEnviado().length === 1, "o envio");
    expect(enviadas.find((o) => o.tipo === "comentario")).toMatchObject({ atividadeId: "sem-os", dados: { texto: "Meus dados de pagamento (Pix) não estão cadastrados." } });
    expect(primeiroAcessoEnviado()[0].dados).toMatchObject({ item: "PIX", resultado: "AVISOU", texto: "Meus dados de pagamento (Pix) não estão cadastrados." });
  });

  describe("o primeiro dia, com a permissão negada e a instalação", () => {
    const FEITO = { ...SERVIDOR, dados: true };
    const guardar = async (g: object) => { const b = await BancoTecnico.abrir("uT"); await b.gravar(CHAVE_PRIMEIRO_ACESSO, g); b.fechar(); };
    const cameraNegada = (estado: string) => {
      Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => { throw new DOMException("não", "NotAllowedError"); } } });
      Object.defineProperty(window.navigator, "permissions", { configurable: true, value: { query: async () => ({ state: estado }) } });
    };
    afterEach(() => {
      delete window.__frivoInstalar; delete window.__frivoInstalado;
      Object.defineProperty(window.navigator, "permissions", { configurable: true, value: undefined });
    });

    it.each([["já negada", "denied"], ["negada agora (o iPhone volta a perguntar)", "prompt"]])("câmera %s: diz onde liberar e 'Fazer depois' leva ao dia; na próxima abertura o passo volta", async (_n, estado) => {
      cameraNegada(estado);
      await guardar({ dispensados: ["instalar", "foto"] });
      await abrirApp({ servidor: FEITO, esperarPor: () => passo() === "camera" });
      if (estado === "prompt") {
        expect($("[data-fazer-depois]")).toBeNull(); // ainda não perguntou: a câmera é pedida antes
        await clicar($("[data-permitir=camera]"));
        await ate(() => !!$("[data-fazer-depois]"), "a saída");
      }
      expect(texto($("[data-como-liberar]"))).toBe("Toque no ícone ao lado do endereço: Permissões › Câmera › Permitir.");
      expect(texto($("[data-permitir=camera]"))).toBe("Tentar de novo");
      if (estado === "denied") {
        await clicar($("[data-permitir=camera]"));
        await ate(() => !!$("[data-motivo-permissao]"), "o aviso");
        expect(texto($("[data-motivo-permissao]"))).toBe("Câmera não permitida neste celular.");
      }
      await clicar($("[data-fazer-depois]"));
      await ate(() => passo() === "lgpd", "o passo seguinte");
      act(() => root!.unmount()); root = undefined; caixa.remove();
      await abrirApp({ servidor: FEITO, esperarPor: () => passo() === "camera" });
    });

    it("o pedido de instalar que chegou no login dá o botão; aceito, o passo termina e não volta", async () => {
      const prompt = vi.fn(async () => {});
      window.__frivoInstalar = Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice: Promise.resolve({ outcome: "accepted" as const }) });
      await abrirApp({ esperarPor: () => passo() === "instalar" });
      await ate(() => !!$("[data-instalar-app]"), "o botão");
      expect($("[data-como-instalar]")).toBeNull();
      await clicar($("[data-instalar-app]"));
      await ate(() => passo() === "dados", "o passo seguinte");
      expect(prompt).toHaveBeenCalledTimes(1);
      expect(texto(document.body)).toContain("Frivo instalado. O ícone está na tela inicial.");
      delete window.__frivoInstalado;
      act(() => root!.unmount()); root = undefined; caixa.remove();
      await abrirApp({ esperarPor: () => passo() === "dados" });
    });
  });

  it("NÃO INTERROMPE: com atividade em andamento o guia não abre (o Meu dia fica como está)", async () => {
    atividades = [EM_ANDAMENTO];
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") || !!$("[data-cartao]") });
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
    expect($("[data-cartao]")).toBeTruthy();
    expect($("[data-nav='dia']")).toBeTruthy();
    // o Perfil continua mostrando o que falta (o técnico faz quando quiser)
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-linha-perfil='acesso']"), "a linha no Perfil");
    expect(texto($("[data-linha-perfil='acesso']"))).toContain("Faltam 2");
  });

  it("NÃO INTERROMPE: a lista do dia ainda não chegou (com sinal): o guia espera por ela antes de decidir", async () => {
    atividades = [EM_ANDAMENTO];
    let soltar!: () => void;
    const segurar = new Promise<void>((r) => { soltar = r; });
    const original = fetchFalso.getMockImplementation()!;
    fetchFalso.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/tecnico/meu-dia") await segurar;
      return original(url, init);
    });
    await abrirApp({ esperarPor: () => !!$("[data-topo-app]") });
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull(); // sem a lista: não sabe, não abre
    soltar();
    await ate(() => !!$("[data-cartao]"), "a lista");
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
  });

  it("o guia aberto sai da frente quando aparece atividade em andamento (a lista nova chegou)", async () => {
    await abrirApp({ esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    // a lista do dia no aparelho agora tem uma atividade em andamento (iniciada em outra aba, ou a lista atualizada)
    const banco = await BancoTecnico.abrir("uT");
    await banco.gravar("meuDia", { dados: { tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades: [EM_ANDAMENTO], anteriores: [] }, baixadoEm: MEIO_DIA });
    banco.fechar();
    // o app volta à frente: o guia lê o aparelho de novo
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await ate(() => !$("[data-guia-primeiro-acesso]"), "o guia sair da frente");
    await ate(() => !!$("[data-nav='dia']"), "o Meu dia com a barra");
  });

  it("fora do Meu dia o guia não abre; voltar ao Meu dia abre", async () => {
    window.history.replaceState(null, "", "/tecnico?ver=agenda");
    await abrirApp({ esperarPor: () => !!$("[data-nav='agenda']") });
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
    await clicar($("[data-nav='dia']"));
    await ate(() => !!$("[data-guia-primeiro-acesso]"), "o guia no Meu dia");
  });

  it("guia desligado pela empresa: nem guia, nem linha no Perfil", async () => {
    await abrirApp({ config: { primeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: false } }, esperarPor: () => !!$("[data-nav='dia']") });
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-linha-perfil='dados']"), "o Perfil");
    expect($("[data-linha-perfil='acesso']")).toBeNull();
  });

  it("sem as marcas do servidor (página sem o guia): nada aparece", async () => {
    await abrirApp({ servidor: null, esperarPor: () => !!$("[data-nav='dia']") });
    await esperar(10);
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
  });
});

describe("A13 — Perfil › Primeiro acesso", () => {
  it("a linha diz quantos obrigatórios faltam; a tela mostra cada item com a situação; tocar abre o passo, com voltar", async () => {
    window.history.replaceState(null, "", "/tecnico?ver=perfil");
    await abrirApp({ esperarPor: () => !!$("[data-linha-perfil='acesso']") });
    expect($("[data-guia-primeiro-acesso]")).toBeNull(); // fora do Meu dia
    expect(texto($("[data-linha-perfil='acesso']"))).toContain("Faltam 2");
    await clicar($("[data-linha-perfil='acesso']"));
    await ate(() => !!$("[data-tela-primeiro-acesso]"), "a tela");
    const situacao = (i: string) => $(`[data-item-primeiro-acesso='${i}']`)?.getAttribute("data-situacao") ?? null;
    // P-01: a configuração de fábrica é "Só na chegada": a localização vai para os recomendados
    expect([...document.querySelectorAll("[data-grupo-primeiro-acesso='Obrigatórios'] [data-item-primeiro-acesso]")].map((b) => b.getAttribute("data-item-primeiro-acesso")))
      .toEqual(["dados", "senha", "assinatura", "camera", "lgpd"]);
    expect([...document.querySelectorAll("[data-grupo-primeiro-acesso='Recomendados'] [data-item-primeiro-acesso]")].map((b) => b.getAttribute("data-item-primeiro-acesso")))
      .toEqual(["localizacao", "notificacoes", "instalar", "foto"]); // sem Pix: sem comissão nem reembolso
    expect(situacao("dados")).toBe("falta");
    expect(situacao("senha")).toBe("feito");
    expect(situacao("assinatura")).toBe("feito");
    expect(situacao("camera")).toBe("indisponivel");
    expect(texto($("[data-item-primeiro-acesso='camera'] [data-situacao-item]"))).toBe("Indisponível");
    await clicar($("[data-item-primeiro-acesso='lgpd']"));
    await ate(() => !!$("[data-primeiro-acesso-passo='lgpd']"), "o passo");
    // um voltar só na tela: o do topo, que agora leva à lista do primeiro acesso (o título é o do passo)
    expect(document.querySelectorAll("[data-voltar-subtela]")).toHaveLength(1);
    expect(texto($("[data-voltar-subtela]"))).toBe("Primeiro acesso");
    expect(texto($("[data-topo-subtela] h1"))).toContain("Privacidade");
    await clicar($("[data-li-ciente] input"));
    await clicar($("[data-confirmar-lgpd]"));
    await ate(() => !!$("[data-lgpd-ciente]"), "ciente");
    await clicar($("[data-voltar-subtela]"));
    await ate(() => !!$("[data-tela-primeiro-acesso]"), "a lista de novo");
    expect(new URLSearchParams(window.location.search).get("sec")).toBe("acesso");
    expect(texto($("[data-voltar-subtela]"))).toBe("Perfil");
    expect(situacao("lgpd")).toBe("feito");
  });

  it("Pix: só para quem tem comissão ou reembolso; conferido pela mesma tela só leitura", async () => {
    window.history.replaceState(null, "", "/tecnico?ver=perfil&sec=acesso");
    await abrirApp({ servidor: { ...SERVIDOR, pixAplica: true }, esperarPor: () => !!$("[data-tela-primeiro-acesso]") });
    expect($("[data-item-primeiro-acesso='pix']")?.getAttribute("data-situacao")).toBe("falta");
    await clicar($("[data-item-primeiro-acesso='pix']"));
    await ate(() => !!$("[data-dados-pagamento-resumo]"), "os dados de pagamento");
    await clicar($("[data-esta-certo]"));
    await ate(() => !!$("[data-conferido]"), "conferido");
    await ate(() => primeiroAcessoEnviado().length === 1, "o envio");
    expect(primeiroAcessoEnviado()[0].dados).toMatchObject({ item: "PIX", resultado: "CONFERIDO" });
  });
});
