/**
 * Toda rota de app/api e toda tela do painel declara quem entra. Rota nova sem permissão reprova aqui.
 * - Rota do sistema: cita a permissão (exigirPermissao, exigirAlgumaPermissao, pode) ou uma GUARDA conhecida.
 * - Rota sem permissão por natureza (link público, webhook, dado da própria pessoa): entra em SEM_PERMISSAO, com o motivo.
 * É leitura de texto (o corpo do método e as funções do próprio arquivo que ele chama), não prova de que a permissão é a
 * certa: isso é dos testes de cada módulo e dos robôs (tests/robo/permissoes.mjs e isolamento.mjs).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();
const METODOS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** Funções que conferem a permissão por dentro, e o arquivo de cada uma. Guarda nova: só entra aqui a que recusa sozinha. */
const GUARDAS: Record<string, string> = {
  barreiraPedidos: "lib/pedido-cliente/guarda", contextoDaSessao: "lib/ia/contexto-server", contextoExecucao: "lib/execucao/contexto",
  exigirAdminEncerramento: "lib/encerramento/guarda", exigirAdminExportacao: "lib/exportacao/acesso", exigirAnexosFornecedor: "lib/cadastros/fornecedor-anexos-server",
  exigirAnexosPedido: "lib/compras/anexos-server", exigirAtendimento: "lib/whatsapp/rota-atendimento", exigirCadastro: "lib/cadastros/rotas",
  exigirConciliar: "lib/financeiro/conciliacao-permissao-server", exigirCusto: "lib/projetos/rotas-planilha", exigirDonoDoFrivo: "lib/empresa/guarda-dono",
  exigirExportacao: "lib/importacao/rotas", exigirFotosProduto: "lib/produtos/fotos-server", exigirImportacao: "lib/importacao/rotas",
  exigirImportarFotos: "lib/importacao/rotas", exigirImportarEtiquetas: "lib/importacao/rotas", exigirImportarLancamentos: "lib/importacao/lancamentos-rotas", exigirLocal: "lib/localizacoes/anexos-server",
  exigirLotes: "lib/importacao/lotes-rotas", exigirNotaRecebida: "lib/permissoes-server", exigirDespesasCampo: "lib/permissoes-server", exigirObraEOs: "lib/projetos/rotas-os",
  exigirOcorrencias: "lib/ocorrencias/api-server", exigirPlanilha: "lib/projetos/rotas-planilha", guardaDaAssinatura: "lib/assinatura/rotas",
  guardaDeDocumentos: "lib/documentos/documentos-rotas", guardaDeEnvio: "lib/documentacao/pacote-rotas", guardaDoAceite: "lib/os/aceite-rotas",
  guardaDoAgendador: "lib/relatorios/agendador-rotas", guardaDoDono: "lib/anotacoes/guarda", guardaDoEnvio: "lib/relatorio-envio/rotas",
  guardaDoFechamento: "lib/contador/pacote-rotas", guardaDoLote: "lib/nfse/lote-rota", guardaDoPacote: "lib/contador/pacote-rotas",
  guardaDosMeusDocumentos: "lib/tecnico/documentos-app", guardaDoRh: "lib/admissao/admissao-rotas", guardaEscritorio: "lib/chat/rotas-server", guardaTecnico: "lib/chat/rotas-server",
  ladosDaPosicao: "lib/financeiro/posicao-contas-server", ladosDasBaixas: "lib/financeiro/baixas-server", podeAbrirRelatorio: "lib/financeiro/relatorios",
  podeCotarPedido: "lib/compras/cotacao", podeEditarPedido: "lib/compras/pedido", podeEnviarPedido: "lib/compras/pedido",
  podeSolicitarCompraDoOrcamento: "lib/orcamentos/compra-faltantes-server", podeVerPedido: "lib/compras/pedido", podeVincularNf: "lib/compras/pedido",
  portaDaLeitura: "lib/os/ja-feita/guarda", portaIaOrcamento: "lib/ia/orcamento/rota", portaVersoes: "lib/orcamentos/versoes-server", previaExclusao: "lib/exclusao/servidor", excluirRegistro: "lib/exclusao/servidor", quemAbreRelatorio: "lib/relatorios/rota",
  quemPersonaliza: "lib/financeiro/relatorios-personalizados-server", relatoriosVisiveis: "lib/financeiro/relatorios",
  responderPrevia: "lib/nfe/previa-nfe-rota", rotaExcluir: "lib/cadastros/rotas", rotaImpacto: "lib/cadastros/rotas", rotaLote: "lib/financeiro/lote-rota",
  rotasColecao: "lib/cadastros/rotas", rotasItem: "lib/cadastros/rotas", sessaoDaContagem: "lib/estoque/contagem-api", sessaoPlano: "lib/financeiro/plano-categorias-rotas",
};
/** O portal do cliente e as rotinas têm guarda própria: sessão do cliente e segredo do agendador */
const GUARDAS_PORTAL: Record<string, string> = {
  exigirPortalNaApi: "lib/portal/modulos-server", guardaPortalDocumentos: "lib/pmoc-portal-rotas", guardaPortalObras: "lib/projetos/portal-server", portaDasPessoas: "lib/portal/pessoas-api",
};

const PESSOA = "dado da própria pessoa logada";
const CATALOGO = "tabela pública do governo, sem dado de empresa";
/** Rota (ou começo de rota, com /*) que não pede permissão, e por quê */
const SEM_PERMISSAO: Record<string, string> = {
  "/api/auth/*": "entrada no sistema",
  "/api/portal-auth/*": "entrada no portal do cliente",
  "/api/portal/definir-senha": "entrada no portal, por token",
  "/api/portal/definir-senha/novo-convite": "entrada no portal, por token",
  "/api/portal/esqueci-senha": "entrada no portal",
  "/api/publico/*": "link público, por token",
  "/api/qr/[token]/chamado": "chamado pelo QR code, por token",
  "/api/webhooks/*": "aviso de fora, com assinatura ou segredo próprio",
  "/api/acesso/renovar": "renova a própria sessão",
  "/api/tecnico/sessao": "diz ao aparelho se o próprio acesso caiu",
  "/api/csp-relatorio": "aviso do navegador, não lê nem devolve dado",
  "/api/compartilhar": "só redireciona",
  "/api/push/*": "aparelhos e avisos da própria pessoa; o diagnóstico é só do administrador",
  "/api/perfil/*": PESSOA,
  "/api/preferencias/[chave]": PESSOA,
  "/api/recentes": PESSOA,
  "/api/notificacoes": PESSOA,
  "/api/alertas/lidos": PESSOA,
  "/api/alertas/dispensados": PESSOA,
  "/api/alertas": "o sino: cada aviso confere a permissão em lib/alertas",
  "/api/busca": "a busca: cada grupo confere a permissão em lib/busca",
  "/api/ia/chat": "o chat: cada ferramenta confere a permissão em lib/ia/ferramentas",
  "/api/ocorrencias/reclamacao-tecnico": "só o técnico da própria OS",
  "/api/tecnico/desempenho": "o desempenho do próprio técnico",
  "/api/tecnico/desempenho/premiacoes/[id]/imagem": "a premiação do próprio técnico",
  "/api/relatorios/tabela/[id]": "cada relatório da lista declara quem abre",
  "/api/configuracoes/qr-code": "o que a página pública do QR code mostra; alterar pede permissão",
  "/api/cnaes": CATALOGO, "/api/municipios": CATALOGO, "/api/cnpj/[cnpj]": CATALOGO,
};

const arquivos = (dir: string, nome: string): string[] => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? arquivos(`${dir}/${d.name}`, nome) : d.name === nome ? [`${dir}/${d.name}`] : []));
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
const cita = (nomes: string[]) => new RegExp(`\\b(?:${nomes.join("|")})\\(`);

/** O corpo de cada método exportado, com as funções do próprio arquivo que ele usa */
export function metodosDaRota(codigo: string): { metodo: string; corpo: string }[] {
  const c = semComentario(codigo);
  const marcas = [...c.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function\s+(\w+)|const\s+(?:(\w+)|\{([^}]+)\})\s*(?::[^=\n]+)?=)/gm)];
  const partes = new Map<string, string>();
  marcas.forEach((m, i) => {
    for (const nome of (m[1] ?? m[2] ?? m[3]).split(",")) partes.set(nome.trim().split(":").pop()!.trim(), c.slice(m.index, marcas[i + 1]?.index ?? c.length));
  });
  return METODOS.filter((m) => new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+(?:${m}\\b|\\{[^}]*\\b${m}\\b)|export\\s*\\{[^}]*\\b${m}\\b`).test(c)).map((metodo) => {
    let corpo = partes.get(metodo) ?? c;
    const vistos = new Set<string>([metodo]);
    for (let achou = true; achou;) {
      achou = false;
      for (const [nome, texto] of partes) {
        if (!vistos.has(nome) && new RegExp(`\\b${nome}\\b`).test(corpo)) { vistos.add(nome); corpo += `\n${texto}`; achou = true; }
      }
    }
    return { metodo, corpo };
  });
}

const rotaDe = (arquivo: string) => `/${arquivo.replace(/^app\//, "").replace(/\/(route\.ts|page\.tsx)$/, "").split("/").filter((s) => !/^\(\w+\)$/.test(s)).join("/")}`;
const isencaoDe = (rota: string) => Object.keys(SEM_PERMISSAO).find((k) => (k.endsWith("/*") ? rota.startsWith(k.slice(0, -1)) : rota === k));
const DIRETA = cita(["exigirPermissao", "exigirAlgumaPermissao", "pode"]);
const PELA_GUARDA = cita(Object.keys(GUARDAS));
const DO_PORTAL = cita(Object.keys(GUARDAS_PORTAL));
/** Tarefas agendadas: responderRotina confere o segredo; as que não a usam citam CRON_SECRET */
const DO_AGENDADOR = /\bresponderRotina\(|\bCRON_SECRET\b/;

/** Os métodos sem guarda de uma rota */
export function semGuarda(rota: string, codigo: string): string[] {
  return metodosDaRota(codigo)
    .filter(({ corpo }) => !DIRETA.test(corpo) && !PELA_GUARDA.test(corpo) && !(rota.startsWith("/api/portal/") && DO_PORTAL.test(corpo)) && !DO_AGENDADOR.test(corpo))
    .map(({ metodo }) => `${metodo} ${rota}`);
}

const ROTAS = arquivos("app/api", "route.ts").map((a) => ({ rota: rotaDe(a), codigo: fs.readFileSync(path.join(RAIZ, a), "utf8") }));

describe("permissão declarada em toda rota", () => {
  it("a leitura acha as rotas e os métodos", () => {
    expect(ROTAS.length).toBeGreaterThan(900);
    expect(ROTAS.filter((r) => metodosDaRota(r.codigo).length === 0).map((r) => r.rota)).toEqual([]);
  });

  it("nenhuma rota de app/api sem permissão, guarda ou motivo", () => {
    const faltam = ROTAS.filter((r) => !isencaoDe(r.rota)).flatMap((r) => semGuarda(r.rota, r.codigo));
    expect(faltam, "Rota sem permissão declarada: usar exigirPermissao (lib/permissoes-server) ou registrar o motivo em SEM_PERMISSAO").toEqual([]);
  });

  it("nenhum motivo sobrando", () => {
    const usados = new Set(ROTAS.filter((r) => semGuarda(r.rota, r.codigo).length).map((r) => isencaoDe(r.rota)));
    expect(Object.keys(SEM_PERMISSAO).filter((k) => !usados.has(k))).toEqual([]);
  });

  it("cada guarda existe e recusa por dentro", () => {
    for (const [nome, arquivo] of Object.entries({ ...GUARDAS, ...GUARDAS_PORTAL })) {
      const c = semComentario(fs.readFileSync(path.join(RAIZ, `${arquivo}.ts`), "utf8"));
      expect(c, `${nome} em ${arquivo}`).toMatch(new RegExp(`export (?:async )?(?:function|const) ${nome}\\b|export \\{[^}]*\\b${nome}\\b`));
      expect(c, `${arquivo} não confere permissão`).toMatch(/\b(?:pode\w*|exigir\w+|permitido|portalPode\w*|authPortal)\(|\brole\b|FRIVO_ADMIN|ehDono/);
    }
  });

  it("a rota que esquece é apontada, e a que declara passa", () => {
    const sem = "export async function GET() {\n  const session = await auth();\n  return ler(session);\n}\n";
    expect(semGuarda("/api/nova", sem)).toEqual(["GET /api/nova"]);
    expect(semGuarda("/api/nova", `${sem}export async function POST() {\n  const g = await exigirPermissao("clientes", "criar");\n}\n`)).toEqual(["GET /api/nova"]);
    expect(semGuarda("/api/nova", "// exigirPermissao( fica no comentário\nexport const GET = () => ler();\n")).toEqual(["GET /api/nova"]);
    expect(semGuarda("/api/nova", 'async function entrar() {\n  return exigirPermissao("clientes");\n}\nexport async function GET() {\n  return entrar();\n}\n')).toEqual([]);
  });
});

/** Telas do painel sem conferência própria, e por quê. As janelas paralelas (@camada) só reabrem a tela de fora, que confere */
const TELAS_SEM_PERMISSAO: Record<string, string> = {
  "/instalar": "instruções de instalação do aplicativo",
  "/financeiro/contas-pagar/importar": "a tela de importação confere (components/importacao)",
  "/financeiro/contas-receber/importar": "a tela de importação confere (components/importacao)",
  "/financeiro/agendador/novo": "lib/relatorios/agendador-tela confere",
  "/financeiro/agendador/[id]": "lib/relatorios/agendador-tela confere",
};

describe("permissão declarada em toda tela do painel", () => {
  it("nenhuma tela sem conferir quem abre", () => {
    const CONFERE = /\b(?:pode\w*|exigir\w*|quem\w*|requisito\w*|acesso\w*|guarda\w*|usuarioVe\w*|redirect)\(/;
    const telas = arquivos("app/(dashboard)", "page.tsx").filter((a) => !a.includes("/@camada/"));
    expect(telas.length).toBeGreaterThan(150);
    const faltam = telas.filter((a) => !CONFERE.test(semComentario(fs.readFileSync(path.join(RAIZ, a), "utf8")))).map(rotaDe);
    expect(faltam.filter((t) => !(t in TELAS_SEM_PERMISSAO))).toEqual([]);
    expect(Object.keys(TELAS_SEM_PERMISSAO).filter((t) => !faltam.includes(t))).toEqual([]);
  });
});
