/**
 * ARQUIVOS, DUAS EMPRESAS (varredura de 24/12), num PostgreSQL real: em cada rota que entrega arquivo, foto ou PDF, a
 * empresa dona abre o dela, a outra empresa não abre, e sem login (ou com o link de outra) também não. São as rotas que a
 * varredura geral não abria por falta de dado: escritório, app do colaborador, links públicos e portal do cliente.
 * O banco do boleto e o emissor da nota são os únicos simulados.
 *
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/arquivos-duas-empresas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { PERMISSOES_PORTAL } from "@/lib/utils";
import { bancoComDuasEmpresas, daEmpresa, entrar } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", async (o) => ({ ...(await o<object>()), getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set() {}, delete() {}, getAll: () => [] }) }));
const doFornecedor = vi.hoisted(() => async () => ({ bytes: new Uint8Array(Buffer.from("%PDF-1.4 teste")), contentType: "application/pdf" }));
vi.mock("@/lib/nfse/plugnotas", async (o) => ({ ...(await o<object>()), baixarNfse: vi.fn(doFornecedor) }));
vi.mock("@/lib/nfe/plugnotas-nfe", async (o) => ({ ...(await o<object>()), baixarArquivoNfe: vi.fn(doFornecedor) }));
vi.mock("@/lib/bancos", async (o) => ({ ...(await o<object>()), adaptadorDoBoleto: () => ({ pdf: async () => `data:application/pdf;base64,${Buffer.from("%PDF-1.4 teste").toString("base64")}` }) }));

type K = "a" | "b";
type Resposta = { status: number; tipo: string; tamanho: number };
type Caso = { rota: string; params?: (dono: K, filho: K) => Record<string, string>; busca?: (dono: K) => string; quem?: "tecnico" };

const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const token = (k: K, nome: string) => `${nome}-${k.repeat(40)}`.slice(0, 40);
const codigo = (k: K) => (k === "a" ? "A" : "B").repeat(12);
const link: Record<string, Record<K, string>> = {};

const dois = (id: string, pai: string, filho: string, arquivo: string) => (d: K, f: K) => ({ [id]: daEmpresa(d, pai), [filho]: daEmpresa(f, arquivo) });
const um = (nome: string, modelo: string) => (d: K) => ({ [nome]: daEmpresa(d, modelo) });

const ESCRITORIO: Caso[] = [
  { rota: "api/atendimento/mensagens/[id]/midia", params: um("id", "WhatsappMensagem") },
  { rota: "api/compras/notas/[id]/danfe", params: um("id", "NotaCompra") },
  { rota: "api/despesas-campo/[id]/foto", params: um("id", "DespesaCampo") },
  { rota: "api/financeiro/extrato/comprovante", busca: (d) => `?pagamento=${daEmpresa(d, "PagamentoContaPagar")}` },
  { rota: "api/financeiro/transferencias/[id]/anexos/[anexoId]", params: dois("id", "TransferenciaConta", "anexoId", "TransferenciaContaAnexo") },
  { rota: "api/fiscal/nfe/[id]/arquivo", params: um("id", "NotaFiscalProduto") },
  { rota: "api/fiscal/notas/[id]/arquivo", params: um("id", "NotaFiscal") },
  { rota: "api/fornecedores/[id]/anexos/[anexoId]", params: dois("id", "Fornecedor", "anexoId", "FornecedorAnexo") },
  { rota: "api/licitacoes/[id]/arquivo", params: um("id", "Licitacao") },
  { rota: "api/manuais/[id]/arquivo", params: um("id", "ManualEquipamento") },
  { rota: "api/ocorrencias/[id]/fotos/[fotoId]", params: dois("id", "PmocOcorrencia", "fotoId", "FotoAtendimento") },
  { rota: "api/orcamentos/[id]/ia/documentos/[documentoId]", params: dois("id", "Orcamento", "documentoId", "OrcamentoIaDocumento") },
  { rota: "api/ordens/[id]/relatorio-foto/[ref]", params: (d, f) => ({ id: daEmpresa(d, "OrdemServico"), ref: `fa.${daEmpresa(f, "FotoAtendimento")}` }) },
  { rota: "api/pedidos-compra/[id]/anexos/[anexoId]", params: dois("id", "PedidoCompraInterno", "anexoId", "PedidoCompraAnexo") },
  { rota: "api/pmocs/laudos/[laudoId]/historico/[itemId]/arquivo", params: dois("laudoId", "LaudoQualidadeAr", "itemId", "LaudoQualidadeArHistorico") },
  { rota: "api/produtos/[id]/fotos/[fotoId]", params: dois("id", "Produto", "fotoId", "ProdutoFoto") },
  { rota: "api/servicos-adicionais/fotos/[id]", params: um("id", "ServicoAdicionalFoto") },
  { rota: "api/unidades/[id]/anexos/[anexoId]", params: dois("id", "Unidade", "anexoId", "UnidadeAnexo") },
  { rota: "api/tecnico/conversas/fotos/[fotoId]", params: um("fotoId", "OsComentarioFoto"), quem: "tecnico" },
  { rota: "api/tecnico/despesas/[id]/foto", params: um("id", "DespesaCampo"), quem: "tecnico" },
  { rota: "api/tecnico/desempenho/premiacoes/[id]/imagem", params: um("id", "DesempenhoPremiacao"), quem: "tecnico" },
  { rota: "api/tecnico/equipamentos/[id]/capa", params: um("id", "Equipamento"), quem: "tecnico" },
];

/** No link público o "filho" é o arquivo pedido com o link de outra empresa */
const refFoto = (f: K) => `fa.${daEmpresa(f, "FotoAtendimento")}`;
const PUBLICAS: Caso[] = [
  { rota: "(publico)/relatorio/[token]/foto/[ref]", params: (d, f) => ({ token: token(d, "rel"), ref: refFoto(f) }) },
  { rota: "(publico)/relatorio/os/[token]/foto/[ref]", params: (d, f) => ({ token: token(d, "rel"), ref: refFoto(f) }) },
  { rota: "(publico)/relatorio/aceite/[token]/foto/[ref]", params: (d, f) => ({ token: token(d, "ace"), ref: refFoto(f) }) },
  { rota: "(publico)/relatorio/atividade/[id]/foto/[ref]", params: (d, f) => ({ id: daEmpresa(d, "AtividadeOs"), ref: refFoto(f) }), busca: (d) => `?t=${link.atividade[d]}` },
  { rota: "(publico)/obra/diario/foto/[fotoId]", params: (_d, f) => ({ fotoId: daEmpresa(f, "FotoAtendimento") }), busca: (d) => `?r=${token(d, "obra")}&o=${encodeURIComponent(link.obra[d])}` },
  { rota: "api/publico/desempenho/[token]/premiacoes/[id]/imagem", params: (d, f) => ({ token: token(d, "tv"), id: daEmpresa(f, "DesempenhoPremiacao") }) },
  { rota: "api/publico/orcamentos/[token]/anexos/[anexoId]", params: (d, f) => ({ token: token(d, "orc"), anexoId: daEmpresa(f, "OrcamentoAnexo") }) },
];

const PORTAL: Caso[] = [
  { rota: "api/portal/boletos/[id]/pdf", params: um("id", "ContaReceber") },
  { rota: "api/portal/chamados/[id]/comentarios/anexos/[anexoId]", params: dois("id", "OrdemServico", "anexoId", "OsComentarioAnexo") },
  { rota: "api/portal/chamados/[id]/fotos/[anexoId]", params: dois("id", "OrdemServico", "anexoId", "OsAnexo") },
  { rota: "api/portal/chamados/[id]/video", params: um("id", "OrdemServico"), busca: (d) => `?anexo=${daEmpresa(d, "OsAnexo")}` },
  { rota: "api/portal/equipamentos/[id]/foto", params: um("id", "Equipamento"), busca: () => "?i=0" },
  { rota: "api/portal/laudos/[id]/arquivo", params: um("id", "LaudoQualidadeAr") },
  { rota: "api/portal/notas-fiscais/[id]/arquivo", params: um("id", "NotaFiscal") },
  { rota: "api/portal/obras/[id]/documentos/[documentoId]", params: dois("id", "Projeto", "documentoId", "ProjetoDocumento") },
  { rota: "api/portal/ocorrencias/[id]/foto", params: um("id", "PmocOcorrencia"), busca: (d) => `?f=${daEmpresa(d, "FotoAtendimento")}` },
  { rota: "api/portal/pedidos-compra/[id]/anexo", params: um("id", "PedidoCliente") },
  { rota: "api/portal/pmocs/[id]/art", params: um("id", "Pmoc") },
];

async function abrir(c: Caso, dono: K, filho: K = dono): Promise<Resposta> {
  const mod: any = await import(/* @vite-ignore */ `@/app/${c.rota}/route`);
  const r: Response = await mod.GET(new NextRequest(`http://localhost/x${c.busca?.(dono) ?? ""}`), { params: Promise.resolve(c.params?.(dono, filho) ?? {}) });
  return { status: r.status, tipo: r.headers.get("Content-Type") ?? "", tamanho: (await r.arrayBuffer()).byteLength };
}
const ehArquivo = (r: Resposta) => { expect(r.status).toBe(200); expect(r.tipo).toMatch(/^(image\/|application\/pdf)/); expect(r.tamanho).toBeGreaterThan(0); };
const doPortal = (k: K, muda: Record<string, unknown> = {}) => {
  sessao.portal = { user: {
    id: daEmpresa(k, "ContatoCliente"), name: "Contato", email: "contato@canario.exemplo", empresaId: daEmpresa(k, "Empresa"), clienteId: daEmpresa(k, "Cliente"), clienteNome: "Cliente",
    papel: "ADMINISTRADOR", locais: [], trocarSenha: false, permissoes: Object.fromEntries(PERMISSOES_PORTAL.map((p) => [p.chave, true])), ...muda,
  } };
};

const banco = bancoComDuasEmpresas("teste_arq_duas");

async function prepararArquivos() {
  const p = banco.prisma;
  const cols: { t: string; c: string; d: string; n: string }[] = await p.$queryRawUnsafe(`SELECT table_name t, column_name c, data_type d, is_nullable n FROM information_schema.columns WHERE table_schema = current_schema()`);
  const mudar = (t: string, c: string, v: string) => p.$executeRawUnsafe(`UPDATE "${t}" SET "${c}" = ${v}`);
  // Todo arquivo no próprio banco (sem armazenamento externo) e com uma imagem de verdade
  for (const { t, c, d, n } of cols) {
    if (/^chave_(arquivo|miniatura)$/.test(c) && n === "YES") await mudar(t, c, "NULL");
    else if (d === "text" && /^(url|conteudo|arquivo|arquivo_url|anexo|imagem|foto|logo|comprovante|art_arquivo)$/.test(c)) await mudar(t, c, `'${FOTO}'`);
    else if (d === "ARRAY" && c === "fotos") await mudar(t, c, `ARRAY['${FOTO}']`);
  }
  const xml = fs.readFileSync(path.resolve(__dirname, "fixtures/nfe", fs.readdirSync(path.resolve(__dirname, "fixtures/nfe")).filter((f) => f.endsWith(".xml"))[0]), "utf8");
  const { assinarOpcoesDiario } = await import("@/lib/projetos/opcoes-link");
  const { tokenDoBoleto } = await import("@/lib/financeiro/boleto-link");
  const { caminhoDoLogo } = await import("@/lib/publico/previa-server");
  link.atividade = {} as any; link.obra = {} as any; link.boleto = {} as any; link.logo = {} as any;
  await p.planoFrivo.updateMany({ data: { frivoIa: true, licitacoes: true } }); // o plano inclui os dois módulos opcionais
  for (const k of ["a", "b"] as const) {
    const id = (m: string) => daEmpresa(k, m);
    const gravar = (m: string, data: object, onde: object = { id: id(m) }) => p[m[0].toLowerCase() + m.slice(1)].updateMany({ where: onde, data });
    const daqui = (dias: number) => new Date(Date.now() + dias * 864e5);
    link.atividade[k] = `ativ-${k.repeat(38)}`; link.obra[k] = assinarOpcoesDiario({ diario: true }, token(k, "obra"))!;
    link.boleto[k] = tokenDoBoleto(id("ContaReceber"), `boleto-${k}`)!; link.logo[k] = caminhoDoLogo(id("Empresa"))!;
    await gravar("RelatorioOs", { tokenPublico: token(k, "rel"), criadoEm: new Date() });
    await gravar("OsAceite", { token: token(k, "ace"), criadoEm: new Date() });
    await gravar("AtividadeOs", { tokenRelatorio: link.atividade[k], status: "CONCLUIDA", criadoEm: new Date(), tecnicoId: id("Tecnico") });
    await gravar("RelatorioLink", { codigo: codigo(k), canceladoEm: null });
    await gravar("OrdemServico", { status: "EM_ANDAMENTO", origem: "PORTAL_CLIENTE", criadoEm: new Date(), clienteId: id("Cliente") });
    await gravar("Projeto", { relatorioToken: token(k, "obra"), ativo: true, situacao: "EM_EXECUCAO", criadoEm: new Date() });
    await gravar("ProjetoDocumento", { ativo: true, visivelCliente: true, arquivoTipo: "image/png" });
    await gravar("Orcamento", { tokenPublico: token(k, "orc"), status: "ENVIADO", criadoEm: new Date(), validadeEm: daqui(30) });
    await gravar("DesempenhoConfig", { tvToken: token(k, "tv") }, { empresaId: id("Empresa") });
    await gravar("DesempenhoPremiacao", { perfilId: null });
    await gravar("FotoAtendimento", { noRelatorio: true, momento: null, criadoEm: new Date(), atividadeId: id("AtividadeOs"), equipamentoId: id("Equipamento") });
    await gravar("OsAnexo", { tipo: "image/png", clientId: `portal-video:${k}`, criadoEm: new Date() });
    await gravar("PmocOcorrencia", { tipo: "PARADO", ativo: true, situacao: "ABERTA", dispensadaEm: null });
    await gravar("Configuracao", { ocorrenciasLigadas: true, ocorrenciasPortalAtencao: true }, { empresaId: id("Empresa") });
    await gravar("Pmoc", { status: "PUBLICADO", ativo: true, dataExpiracao: daqui(90), artId: null });
    await gravar("PedidoCliente", { origem: "PORTAL" });
    await gravar("ContaReceber", { status: "A_RECEBER", excluidaEm: null, boletoStatus: "EMITIDO", boletoId: `boleto-${k}` });
    await gravar("NotaFiscal", { status: "CONCLUIDO", plugnotasId: `nota-${k}`, ambiente: "PRODUCAO" });
    await gravar("NotaFiscalProduto", { status: "CONCLUIDO", plugnotasId: `nfe-${k}` });
    await gravar("NotaCompra", { xml });
    await gravar("WhatsappMensagem", { midiaSituacao: "OK", tipo: "imagem", midiaMime: "image/png" });
    await gravar("OrcamentoIaDocumento", { status: "PRONTO", mime: "application/pdf" });
    await gravar("ManualEquipamento", { tipo: "PDF" });
    await gravar("OsComentario", { ordemServicoId: id("OrdemServico"), atividadeId: id("AtividadeOs"), canal: "OS", apagadaEm: null });
    await gravar("DespesaCampo", { tecnicoId: id("Tecnico") });
    await p.despesaCampoFoto.deleteMany({ where: { despesaId: id("DespesaCampo") } }); // a foto usa o id da despesa
    await p.despesaCampoFoto.create({ data: { despesaId: id("DespesaCampo"), conteudo: FOTO } });
  }
}

describe.skipIf(!process.env.PG_TESTE_URL)("arquivos: cada empresa abre só os seus (Postgres real)", () => {
  beforeAll(async () => { await banco.subir(); await prepararArquivos(); }, 300_000);
  afterAll(() => banco.descer());

  it.each(ESCRITORIO)("$rota", async (c) => {
    sessao.portal = null;
    const quem = c.quem ?? "administrador";
    entrar(sessao, "a", quem);
    ehArquivo(await abrir(c, "a"));
    const comFilho = JSON.stringify(c.params?.("b", "a")) !== JSON.stringify(c.params?.("b", "b"));
    entrar(sessao, "b", quem);
    expect((await abrir(c, "a")).status).toBe(404);
    if (comFilho) expect((await abrir(c, "b", "a")).status).toBe(404); // o registro dela com o arquivo da outra
    ehArquivo(await abrir(c, "b"));
    sessao.atual = null;
    expect((await abrir(c, "a")).status).toBe(401);
  }, 60_000);

  it.each(PUBLICAS)("link público: $rota", async (c) => {
    sessao.atual = null;
    for (const [k, outra] of [["a", "b"], ["b", "a"]] as const) {
      ehArquivo(await abrir(c, k));
      expect((await abrir(c, k, outra)).status).toBe(404);
    }
  }, 60_000);

  it("link público do boleto, da logo e da imagem da conversa", async () => {
    sessao.atual = null;
    const boleto: Caso = { rota: "api/publico/boleto/[token]", params: (d) => ({ token: link.boleto[d] }) };
    ehArquivo(await abrir(boleto, "a"));
    const [, assinaturaB] = link.boleto.b.split(".");
    expect((await abrir({ ...boleto, params: () => ({ token: `${daEmpresa("a", "ContaReceber")}.${assinaturaB}` }) }, "a")).status).toBe(404);

    const busca = (k: K) => link.logo[k].slice(link.logo[k].indexOf("?"));
    const logo: Caso = { rota: "api/publico/logo", busca };
    ehArquivo(await abrir(logo, "a"));
    expect((await abrir({ ...logo, busca: () => `?e=${daEmpresa("a", "Empresa")}&s=${new URLSearchParams(busca("b")).get("s")}` }, "a")).status).toBe(404);

    ehArquivo(await abrir({ rota: "api/publico/relatorio-logo", busca: (d) => `?c=${codigo(d)}` }, "a"));
    ehArquivo(await abrir({ rota: "api/publico/relatorio-logo", busca: (d) => `?a=${daEmpresa(d, "AtividadeOs")}&t=${link.atividade[d]}` }, "a"));
    expect((await abrir({ rota: "api/publico/relatorio-logo", busca: () => `?a=${daEmpresa("a", "AtividadeOs")}&t=${link.atividade.b}` }, "a")).status).toBe(404);

    ehArquivo(await abrir({ rota: "api/publico/conversa-imagem/[empresaId]", params: um("empresaId", "Empresa") }, "a"));
    ehArquivo(await abrir({ rota: "api/publico/setor-imagem/[setorId]", params: um("setorId", "ConversaSetor") }, "a"));
  }, 60_000);

  it.each(PORTAL)("portal: $rota", async (c) => {
    sessao.atual = null;
    doPortal("a");
    ehArquivo(await abrir(c, "a"));
    doPortal("b");
    expect((await abrir(c, "a")).status).toBe(404);
    if (JSON.stringify(c.params?.("b", "a")) !== JSON.stringify(c.params?.("b", "b"))) expect((await abrir(c, "b", "a")).status).toBe(404);
    doPortal("a", { clienteId: "outro-cliente" }); // outro cliente da mesma empresa
    expect((await abrir(c, "a")).status).toBe(404);
    doPortal("a", { permissoes: {}, email: "sem.acesso@canario.exemplo" });
    expect([403, 404]).toContain((await abrir(c, "a")).status);
    sessao.portal = null;
    expect((await abrir(c, "a")).status).toBe(401);
  }, 60_000);
});
