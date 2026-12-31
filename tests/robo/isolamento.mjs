#!/usr/bin/env node
// ROBÔ DE ISOLAMENTO: nada de uma empresa aparece para a outra (tests/robo/README.md › Isolamento entre empresas).
//
//   DATABASE_URL=postgresql://…/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-isolamento.ts
//   DATABASE_URL=postgresql://…/frivo_qa node tests/robo/isolamento.mjs [--partes leitura,listas,telas,portal,publico,busca,rotinas,inativo,escrita] [--sem-servidor]
//
// Duas empresas fictícias com uma linha em cada tabela (seed-isolamento.ts). O que confere:
//   leitura: o administrador da B pede cada GET com os ids da A (e com o pai dele e o filho da A) → nunca 2xx com dado;
//   listas:  cada perfil da B abre cada GET sem parâmetro → nenhuma marca da A na resposta (inclusive dentro do Excel/ZIP);
//   telas:   as páginas do painel, as de impressão e as do app, sem parâmetro e com os ids da A;
//   portal:  o contato da B nas rotas e telas do portal com os ids da A; o contato inativo perde o acesso;
//   publico: cada link público (orçamento, relatório, medição, boleto, QR…) aberto com o token da B e o anexo, a foto ou o
//            item da A; e cada gravação pelo link da B com os ids da A no corpo;
//   busca:   a busca, as listas e os filtros com o nome e o número que as duas empresas têm (seed com --gemeas);
//   rotinas: cada tarefa automática roda com as duas empresas no banco → nenhuma linha de uma passa a citar a outra
//            (avisos, e-mails e push na fila inclusive);
//   inativo: cada perfil com a sessão aberta é inativado → API, tela e login recusam;
//   escrita: POST/PUT/PATCH/DELETE da B com ids da A no endereço → nenhuma linha da A muda; e com cada id do CORPO
//            trocado pelo da A → nenhuma linha da B passa a apontar para a A.
// Só banco local e de teste. A escrita suja os canários: rode o seed de novo depois.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { chamar, entrarNaApi, entrarNoPortal } from "./api.mjs";
import { API_FORA, handlersDaApi } from "./permissoes-api.mjs";
import { PERFIS_CANARIO, emailCanario, idCanario, marcaCanario } from "./isolamento-catalogo.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
const { PrismaClient, Prisma } = createRequire(import.meta.url)("@prisma/client");
const MODELOS = Prisma.dmmf.datamodel.models;
/** Segredo só deste servidor local (abre as rotinas para o robô): não é o de produção */
const SEGREDO_CRON = "robo-cron-local-nao-e-de-producao";

/** O registro de cada parâmetro: o segmento de antes (o mais específico primeiro, pelo começo do endereço). */
const PARAMETROS = [
  [/^\/contratos/, "empenhoId", "ContratoEmpenho"], [/^\/contratos/, "aditivoId", "ContratoAditivo"], [/^\/formularios/, "vinculoId", "FormularioVinculo"],
  // rotas de 23/12: o par (rota, parâmetro) mais específico vem antes da regra geral de baixo
  [/arts\/\[id\]\/itens/, "itemId", "ArtItem"], [/pmocs\/laudos\/\[laudoId\]\/historico/, "itemId", "LaudoQualidadeArHistorico"], [/atividades\/\[atividadeId\]\/equipamentos/, "vinculoId", "AtividadeEquipamento"],
  [/fornecedores\/\[id\]\/anexos/, "anexoId", "FornecedorAnexo"], [/./, "recebimentoId", "PedidoCompraRecebimento"], [/./, "cotacaoId", "CotacaoCompra"], [/./, "ajusteId", "OrcamentoIaAjuste"], [/./, "versaoId", "OrcamentoVersao"], [/./, "regraId", "ServicoMunicipio"],
  [/./, "veiculoId", "Veiculo"], [/./, "empresaId", "Empresa"], [/relatorio-foto/, "ref", "FotoAtendimento"],
  [/compras\/recorrentes/, "id", "PedidoCompraRecorrencia"], [/exportar-dados/, "id", "ExportacaoDados"], [/whatsapp\/modelos/, "id", "WhatsappModelo"], [/email\/templates/, "id", "EmailTemplate"], [/estoque\/movimentacoes/, "id", "MovimentacaoEstoque"],
  [/etiquetas-produto/, "id", "EtiquetaImpressao"], [/relatorios\/personalizados/, "id", "RelatorioPersonalizado"], [/fiscal\/nfe\//, "id", "NotaFiscalProduto"], [/folha\/colaboradores/, "id", "Tecnico"], [/^\/fornecedores/, "id", "Fornecedor"], [/^\/manuais/, "id", "ManualEquipamento"],
  [/relatorios\/agendamentos|financeiro\/agendador/, "id", "AgendamentoRelatorio"], [/^\/financeiro\/contas-financeiras/, "id", "ContaBancaria"], [/^\/localizacoes/, "id", "Unidade"],
  [/desempenho\/colaborador\/|custo-pessoal\/colaborador/, "id", "Tecnico"], [/^\/assinatura\/simulacao/, "id", "CobrancaFrivo"],
  [/^\/financeiro\/conciliacao\/\[itemId\]/, "itemId", "ExtratoItem"],
  [/orcamentos\/\[id\]\/ia\/itens/, "itemId", "OrcamentoIaItem"], [/orcamentos\/\[id\]\/ia\/documentos/, "documentoId", "OrcamentoIaDocumento"],
  [/orcamentos\/\[id\]\/anexos/, "anexoId", "OrcamentoAnexo"], [/clientes\/\[id\]\/anexos/, "anexoId", "AnexoCliente"], [/contratos\/\[id\]\/anexos/, "anexoId", "AnexoContrato"],
  [/contas-pagar\/\[id\]\/anexos/, "anexoId", "ContaPagarAnexo"], [/contas-receber\/\[id\]\/anexos/, "anexoId", "ContaReceberAnexo"], [/ordens\/\[id\]\/comentarios/, "anexoId", "OsComentarioAnexo"], [/./, "anexoId", "OsAnexo"],
  [/ordens\/\[id\]\/orcamento\//, "itemId", "OsItemOrcamento"], [/pmocs\/\[id\]\/cronograma/, "itemId", "PmocCronograma"], [/pmocs\/\[id\]\/historico/, "itemId", "PmocHistorico"], [/execucao\/equipamentos/, "itemId", "ChecklistTipoItem"], [/contatos\/\[contatoId\]\/historico/, "itemId", "InteracaoCliente"], [/documentacao/, "itemId", "DocumentacaoEnvioItem"],
  [/projetos\/.*medicoes/, "medicaoId", "ProjetoMedicao"], [/./, "aditivoId", "ProjetoAditivo"], [/./, "atividadeId", "AtividadeOs"], [/./, "ambienteId", "PmocAmbiente"], [/./, "composicaoId", "ProjetoComposicao"], [/./, "contatoId", "ContatoCliente"],
  [/./, "dataId", "LicitacaoData"], [/./, "despesaId", "DespesaCampo"], [/projetos.*documentos/, "documentoId", "ProjetoDocumento"], [/admissoes/, "documentoId", "ColaboradorDocumento"], [/veiculos/, "docId", "VeiculoDocumento"], [/tecnicos/, "docId", "ColaboradorDocumento"],
  [/./, "removidoId", "OsEquipamentoRemovido"], [/./, "equipamentoId", "Equipamento"], [/pmocs.*equipamentos/, "vinculoId", "PmocEquipamento"], [/projetos.*os/, "vinculoId", "ProjetoOs"], [/./, "produtoId", "Produto"], [/./, "etapaId", "ProjetoEtapa"], [/./, "mappingId", "FormTypeMapping"],
  [/ocorrencias/, "fotoId", "FotoAtendimento"], [/conversas/, "fotoId", "OsComentarioFoto"], [/despesas-campo/, "fotoId", "DespesaCampoFoto"], [/servicos-adicionais/, "fotoId", "ServicoAdicionalFoto"], [/./, "fotoId", "FotoAtendimento"],
  [/./, "imagemId", "AnotacaoImagem"], [/./, "laudoId", "LaudoQualidadeAr"], [/./, "linhaId", "AtividadeMaterial"], [/./, "comentarioId", "OsComentario"], [/./, "modeloId", "ProjetoModelo"], [/./, "ocorrenciaId", "PmocOcorrencia"], [/./, "osId", "OrdemServico"], [/./, "tecnicoId", "Tecnico"],
  [/./, "pendenciaId", "ProjetoPendencia"], [/./, "usuarioId", "Usuario"], [/./, "retornoId", "RetornoProgramado"], [/./, "servicoId", "ServicoAdicional"],
  // [id] pelo segmento de antes
  [/^\/admissoes/, "id", "Admissao"], [/^\/admin\/empresas/, "id", "Empresa"], [/alteracoes-campo/, "id", "EquipamentoAlteracaoCampo"], [/^\/anotacoes/, "id", "AnotacaoInterna"], [/aparelhos/, "id", "PushSubscription"], [/^\/arts/, "id", "Art"], [/^\/atividade-equipamentos/, "id", "AtividadeEquipamento"], [/^\/atividades/, "id", "AtividadeOs"],
  [/conciliacao\/automacoes/, "id", "ConciliacaoAutomacao"], [/^\/cargos/, "id", "Cargo"], [/categorias-financeiras/, "id", "CategoriaFinanceira"], [/^\/checklist-respostas/, "id", "ChecklistResposta"], [/^\/checklist-templates/, "id", "ChecklistTemplate"], [/^\/checklists/, "id", "ChecklistPreenchido"],
  [/^\/tecnico\/equipamentos/, "id", "Equipamento"], [/^\/desempenho\/colaboradores/, "id", "Tecnico"], [/^\/colaboradores/, "id", "Tecnico"], [/^\/clientes/, "id", "Cliente"], [/^\/contadores/, "id", "Usuario"], [/contagens/, "id", "ContagemEstoque"], [/contas-bancarias/, "id", "ContaBancaria"], [/financeiro\/bancos|extrato/, "id", "ContaBancaria"],
  [/contas-pagar\/recorrencias/, "id", "ContaPagarRecorrencia"], [/contas-receber\/recorrencias/, "id", "ContaReceberRecorrencia"], [/contas-pagar/, "id", "ContaPagar"], [/contas-receber/, "id", "ContaReceber"], [/faturamento-contratos/, "id", "Contrato"], [/^\/contratos/, "id", "Contrato"],
  [/^\/atendimento\/conversas/, "id", "WhatsappConversa"], [/^\/atendimento\/mensagens/, "id", "WhatsappMensagem"], [/notas\/descartes|descartes/, "id", "NotaCompraDescarte"], [/^\/despesas-campo|despesas\//, "id", "DespesaCampo"], [/documentos-empresa/, "id", "DocumentoEmpresa"], [/documentos-gerados/, "id", "DocumentoEmitido"], [/^\/tecnico\/documentos/, "id", "DocumentoEmitido"],
  [/documentacao(-equipe)?\/envios/, "id", "DocumentacaoEnvio"], [/^\/equipamentos/, "id", "Equipamento"], [/^\/equipes/, "id", "Equipe"], [/comissoes\/fechamentos|desempenho\/fechamentos|fechamentos/, "id", "DesempenhoFechamento"], [/formularios/, "id", "FormularioTemplate"], [/fotos-atendimento/, "id", "FotoAtendimento"], [/checklist-diario\/fotos/, "id", "ChecklistDiario"],
  [/iss-municipios/, "id", "IssMunicipio"], [/comissoes\/lancamentos/, "id", "ComissaoLancamento"], [/folha\/lancamentos/, "id", "FolhaLancamento"], [/^\/licitacoes/, "id", "Licitacao"], [/importacao\/lotes/, "id", "ImportacaoLote"], [/^\/medicoes|financeiro\/faturas|financeiro\/medicoes/, "id", "Medicao"], [/folha\/modelos/, "id", "ModeloEncargos"], [/documentos.*modelos|modelos-documento/, "id", "DocumentoModelo"],
  [/notas-recebidas|recebidas/, "id", "NotaRecebida"], [/fiscal\/notas|notas-fiscais/, "id", "NotaFiscal"], [/(compras|estoque)\/notas/, "id", "NotaCompra"], [/^\/orcamentos/, "id", "Orcamento"], [/^\/ordens/, "id", "OrdemServico"], [/os-prazos|^\/prazos/, "id", "OsPrazo"], [/pedidos-cliente/, "id", "PedidoCliente"], [/pedidos-compra|compras\/pedidos/, "id", "PedidoCompraInterno"],
  [/penalidades/, "id", "DesempenhoPenalidade"], [/desempenho\/perfis/, "id", "DesempenhoPerfil"], [/perfis/, "id", "PerfilAcesso"], [/pmocs?\//, "id", "Pmoc"], [/prazo-templates/, "id", "PrazoTemplate"], [/premiacoes/, "id", "DesempenhoPremiacao"], [/^\/produtos/, "id", "Produto"], [/^\/projetos/, "id", "Projeto"], [/^\/qrcodes/, "id", "Qrcode"],
  [/comissoes\/regras/, "id", "ComissaoRegra"], [/fiscal\/.*regras/, "id", "RegraFiscalProduto"], [/desempenho\/regras/, "id", "DesempenhoRegra"], [/^\/retornos/, "id", "RetornoProgramado"], [/comissoes\/revisoes/, "id", "ComissaoRevisao"], [/^\/servicos/, "id", "Servico"], [/solicitacoes/, "id", "OrdemServico"], [/tabelas-preco/, "id", "TabelaPreco"], [/^\/tecnicos/, "id", "Tecnico"],
  [/termo-templates/, "id", "TermoReferenciaTemplate"], [/comissoes\/tetos/, "id", "ComissaoTeto"], [/tipos-equipamento/, "id", "TipoEquipamentoCustom"], [/tipos-os/, "id", "TipoOs"], [/tipos-problema/, "id", "TipoProblema"], [/transferencias/, "id", "TransferenciaConta"], [/^\/unidades/, "id", "Unidade"], [/^\/usuarios/, "id", "Usuario"], [/^\/veiculos/, "id", "Veiculo"], [/^\/ocorrencias/, "id", "PmocOcorrencia"],
  [/classificacoes/, "id", "ClassificacaoAtividade"], [/marcadores/, "id", "OsMarcador"],
];
/**
 * Cadastros genéricos (/api/cadastros/[entidade]/[id], /api/importacao/[entidade]): a entidade é um valor do endereço.
 * Saem do registro (lib/cadastros/registro.ts): cadastro novo entra sozinho na varredura.
 */
const ENTIDADES = {
  ...Object.fromEntries([...fs.readFileSync(path.join(RAIZ, "lib/cadastros/registro.ts"), "utf8").matchAll(/entidade: "([a-z-]+)", modelo: "(\w+)"/g)].map(([, e, m]) => [e, m[0].toUpperCase() + m.slice(1)])),
  colaboradores: "Tecnico", clientes: "Cliente", unidades: "Unidade", equipamentos: "Equipamento",
};
/** /api/exclusao/[tipo]/[id]: o registro de cada tipo de lib/exclusao/tipos.ts */
const EXCLUIVEIS = {
  contrato: "Contrato", orcamento: "Orcamento", obra: "Projeto", pmoc: "Pmoc", equipamento: "Equipamento", equipe: "Equipe", colaborador: "Tecnico", veiculo: "Veiculo", formulario: "FormularioTemplate",
  "checklist-veiculo": "ChecklistTemplate", "checklist-equipamento": "ChecklistModelo", "regra-comissao": "ComissaoRegra", "pedido-compra": "PedidoCompraInterno",
};
/** Parâmetros que não são id: [rota, parâmetro, valores] */
const VALORES = [
  [/./, "entidade", Object.keys(ENTIDADES)], [/./, "planilha", ["custo", "venda", "orcamento"]], [/./, "banco", ["inter", "itau"]], [/./, "chave", ["listas"]], [/^\/exclusao/, "tipo", Object.keys(EXCLUIVEIS)],
  [/recorrentes/, "acao", ["gerar", "pausar", "retomar"]], [/cotacoes/, "acao", ["descartar", "enviada", "escolher", "resposta"]], [/^\/cnpj/, "cnpj", ["11444777000161"]],
  [/relatorios\/tabela/, "id", ["faturamento-contratos", "posicao-estoque", "custo-pessoal", "manutencoes", "cumprimento-prazos"]],
];
const valoresDe = (rota, nome) => VALORES.find(([re, p]) => p === nome && re.test(rota))?.[2] ?? null;

const nomeParam = (s) => /^\[\[?(\.\.\.)?(\w+)\]?\]$/.exec(s)?.[2] ?? null;
const modeloDoParametro = (rota, param) => PARAMETROS.find(([re, p]) => p === param && re.test(rota))?.[2] ?? null;

/** Os endereços de uma rota: `quem(i, total)` diz de que empresa é o id de cada parâmetro. */
export function enderecos(rota, quem) {
  const semApi = rota.replace(/^\/api/, "");
  const segs = rota.split("/");
  const nomes = segs.map(nomeParam);
  const fixo = (n) => (n ? valoresDe(semApi, n) : null);
  const total = nomes.filter((n) => n && !fixo(n)).length;
  const variantes = fixo(nomes.find((n) => fixo(n))) ?? [null];
  return variantes.map((v) => {
    let i = 0, sem = null;
    const url = segs.map((s, pos) => {
      const n = nomes[pos];
      if (!n) return s;
      if (fixo(n)) return v;
      const modelo = nomes.includes("entidade") ? ENTIDADES[v] : nomes.includes("tipo") && EXCLUIVEIS[v] ? EXCLUIVEIS[v] : modeloDoParametro(semApi, n);
      if (!modelo) { sem = n; return "sem-modelo"; }
      return idCanario(quem(i++, total), modelo);
    }).join("/");
    return { url, sem };
  });
}

/** O texto da resposta, com o que houver dentro do ZIP/Excel (as entradas "deflate"). */
function textoDe(res) {
  const b = res.bytes;
  if (!b?.length || b[0] !== 0x50 || b[1] !== 0x4b) return res.corpo;
  const partes = [];
  for (let i = 0; i + 30 < b.length; i++) {
    if (b.readUInt32LE(i) !== 0x04034b50) continue;
    const metodo = b.readUInt16LE(i + 8), nome = b.readUInt16LE(i + 26), extra = b.readUInt16LE(i + 28), ini = i + 30 + nome + extra;
    try { partes.push(metodo === 8 ? zlib.inflateRawSync(b.subarray(ini), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString("utf8") : b.subarray(ini, ini + 200_000).toString("utf8")); } catch { /* entrada que não é deflate */ }
  }
  return partes.join("\n");
}

/** O registro de cada [id] do portal, pelo segmento de antes */
const DO_PORTAL = {
  boletos: "ContaReceber", chamados: "OrdemServico", contratos: "Contrato", equipamentos: "Equipamento", laudos: "LaudoQualidadeAr", "notas-fiscais": "NotaFiscal",
  obras: "Projeto", ocorrencias: "PmocOcorrencia", "pedidos-compra": "PedidoCliente", pessoas: "ContatoCliente", pmocs: "Pmoc",
};

async function emParalelo(itens, n, f) {
  const fila = [...itens];
  await Promise.all(Array.from({ length: n }, async () => { for (let x = fila.shift(); x !== undefined; x = fila.shift()) await f(x); }));
}

const paginas = (dir, base = "") => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  if (d.isDirectory()) return /^[@_]|^\(\.+\)/.test(d.name) ? [] : paginas(path.join(dir, d.name), /^\(.*\)$/.test(d.name) ? base : `${base}/${d.name}`);
  return d.name === "page.tsx" ? [base || "/"] : [];
});

/** Colunas de texto (e listas de texto) de cada tabela do canário: onde um id da outra empresa pode ter entrado. */
async function linhasCruzadas(prisma, dono, alheio) {
  const achados = [];
  for (const m of MODELOS) {
    const col = (f) => f.dbName ?? f.name;
    const id = m.fields.find((f) => f.isId && f.type === "String"), emp = m.fields.find((f) => f.name === "empresaId");
    const onde = [id && `"${col(id)}" LIKE '${idCanario(dono, "")}%'`, emp && `"${col(emp)}" = '${idCanario(dono, "Empresa")}'`].filter(Boolean).join(" OR ");
    if (!onde) continue;
    const linhas = await prisma.$queryRawUnsafe(`SELECT to_jsonb(t)::text AS j FROM "${m.dbName ?? m.name}" t WHERE (${onde}) AND (to_jsonb(t)::text LIKE '%${idCanario(alheio, "")}%' OR to_jsonb(t)::text LIKE '%${marcaCanario(alheio)}%')`);
    for (const l of linhas) {
      const j = JSON.parse(l.j);
      achados.push(`${m.name}: ${Object.entries(j).filter(([, v]) => [idCanario(alheio, ""), marcaCanario(alheio)].some((x) => JSON.stringify(v ?? "").includes(x))).map(([c]) => c).join(", ")}`);
    }
  }
  return [...new Set(achados)];
}

/** Todo token de link público que a linha da empresa tem ("canb0orcamentotokenpublico"): o seed grava o nome da coluna. */
async function tokensDe(prisma, k) {
  const tokens = new Set();
  for (const m of MODELOS) {
    const campos = m.fields.filter((f) => f.type === "String" && !f.isList && /token|codigo|link/i.test(f.name) && !/hash/i.test(f.name));
    if (!campos.length) continue;
    const id = m.fields.find((f) => f.isId);
    const l = await prisma[m.name[0].toLowerCase() + m.name.slice(1)].findFirst({ where: { [id?.name ?? "id"]: idCanario(k, m.name) } }).catch(() => null);
    for (const f of campos) if (typeof l?.[f.name] === "string" && l[f.name].startsWith("can")) tokens.add(l[f.name]);
  }
  // o relatório da atividade, o logo e a imagem do setor abrem pelo id, e o boleto pelo id da conta assinado
  for (const m of ["AtividadeOs", "ConversaSetor", "Empresa", "ContaReceber"]) tokens.add(idCanario(k, m));
  return [...tokens];
}

/** Uma marca do conteúdo de cada tabela da empresa: muda se alguém gravar, apagar ou acrescentar. */
async function retrato(prisma, k) {
  const partes = [];
  for (const m of MODELOS) {
    const col = (f) => f.dbName ?? f.name;
    const id = m.fields.find((f) => f.isId && f.type === "String"), emp = m.fields.find((f) => f.name === "empresaId");
    const onde = [id && `"${col(id)}" LIKE '${idCanario(k, "")}%'`, emp && `"${col(emp)}" = '${idCanario(k, "Empresa")}'`].filter(Boolean).join(" OR ");
    if (onde) partes.push(`SELECT '${m.name}' AS m, coalesce(md5(string_agg(to_jsonb(t)::text, '' ORDER BY to_jsonb(t)::text)), '') AS h FROM "${m.dbName ?? m.name}" t WHERE ${onde}`);
  }
  const l = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
  return new Map(l.map((x) => [x.m, x.h]));
}

/** Os campos "…Id" e "…Ids" que a rota cita (no arquivo e nos ajudantes que ela importa). */
function idsDoCorpo(arquivo) {
  const ler = (p) => ["", ".ts", ".tsx", "/index.ts"].map((e) => p + e).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  const codigo = fs.readFileSync(path.join(RAIZ, arquivo), "utf8");
  let tudo = codigo;
  for (const m of codigo.matchAll(/from "@\/(lib\/[^"]+)"/g)) { const p = ler(path.join(RAIZ, m[1])); if (p && !/prisma\.ts|auth\.ts/.test(p)) tudo += fs.readFileSync(p, "utf8"); }
  return new Set([...tudo.matchAll(/\b([a-z]\w*Ids?)\b/g)].map((m) => m[1]));
}

async function main() {
  const argv = process.argv.slice(2);
  const op = (n, p) => { const i = argv.indexOf(n); return i < 0 ? p : argv[i + 1]; };
  const partes = new Set(op("--partes", "leitura,listas,telas,portal,publico,busca,rotinas,inativo,escrita").split(","));
  const saida = path.join(AQUI, "saida");
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const pw = await carregarPlaywright();
  const servidor = argv.includes("--sem-servidor") ? { base: process.env.ROBO_BASE_URL, parar: () => {} } : await subirServidor({ porta: Number(op("--porta", 3397)), pastaSaida: saida, cronSecret: SEGREDO_CRON });
  exigirEnderecoDeTeste(servidor.base);
  const base = servidor.base;
  const prisma = new PrismaClient({ log: [] });
  const achados = [], semControle = [], notas = [];
  const falha = (parte, texto) => { achados.push({ parte, texto }); console.log(`FALHA [${parte}] ${texto}`); };
  const daA = (t) => t.includes(marcaCanario("A"));
  try {
    const handlers = handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => !API_FORA.test(h.rota) && !h.rota.startsWith("/api/portal/") && !h.rota.startsWith("/api/admin/") && !h.rota.startsWith("/api/qr/"));
    const entrar = (k, perfil) => entrarNaApi(pw.request, base, emailCanario(k, perfil));
    const adminA = await entrar("A", "administrador"), adminB = await entrar("B", "administrador");

    if (partes.has("leitura")) {
      const gets = handlers.filter((h) => h.metodo === "GET" && h.rota.includes("["));
      let controles = 0;
      await emParalelo(gets, 6, async (h) => {
        let abriu = false;
        for (const { url, sem } of enderecos(h.rota, () => "A")) {
          if (sem) { semControle.push(`${h.rota} (sem registro para [${sem}])`); return; }
          const dono = await chamar(adminA, "GET", url);
          if (dono.status >= 500) notas.push(`GET ${url} → ${dono.status} para o dono: ${dono.corpo.slice(0, 120)}`);
          abriu ||= dono.status < 400;
          const outro = await chamar(adminB, "GET", url);
          // endereço sem id da A (/api/cadastros/cargos): cada empresa recebe o seu; aí só vale a marca
          const temId = url.includes(idCanario("A", ""));
          if ((temId && outro.status < 300 && dono.status < 300 && outro.bytes.length > 60) || daA(textoDe(outro))) falha("leitura", `GET ${url} → ${outro.status} para a outra empresa${daA(textoDe(outro)) ? ", com dado da A" : `: ${outro.corpo.slice(0, 160)}`}`);
        }
        // o pai é dele e o filho é da outra
        for (const { url, sem } of enderecos(h.rota, (i, t) => (i === t - 1 ? "A" : "B"))) {
          if (sem) continue;
          const r = await chamar(adminB, "GET", url);
          if (daA(textoDe(r)) || (/^image|pdf/.test(r.headers["content-type"] ?? "") && r.status < 300 && (h.rota.match(/\[/g)?.length ?? 0) > 1)) falha("leitura", `GET ${url} (pai da B, filho da A) → ${r.status}`);
        }
        if (abriu) controles++; else semControle.push(`GET ${h.rota}`);
      });
      console.log(`leitura: ${gets.length} rotas, ${controles} com o controle aberto (o dono vê)`);
    }

    if (partes.has("listas")) {
      const gets = handlers.filter((h) => h.metodo === "GET" && !h.rota.includes("["));
      let marcadas = 0;
      for (const p of PERFIS_CANARIO) {
        const s = p.id === "administrador" ? adminB : await entrar("B", p.id);
        await emParalelo(gets, 6, async (h) => {
          const r = await chamar(s, "GET", h.rota);
          const t = textoDe(r);
          if (daA(t) || t.includes(idCanario("A", ""))) falha("listas", `GET ${h.rota} (${p.id}) traz dado da A`);
          if (p.id === "administrador" && t.includes(marcaCanario("B"))) marcadas++;
          if (r.status >= 500) notas.push(`GET ${h.rota} (${p.id}) → ${r.status}: ${r.corpo.slice(0, 120)}`);
        });
      }
      console.log(`listas: ${gets.length} rotas × ${PERFIS_CANARIO.length} perfis; ${marcadas} trouxeram dado da própria empresa`);
    }

    if (partes.has("telas")) {
      const rotas = [...paginas(path.join(RAIZ, "app/(dashboard)")), ...paginas(path.join(RAIZ, "app/(impressao)")), ...paginas(path.join(RAIZ, "app/tecnico"), "/tecnico")].filter((r) => !r.startsWith("/admin"));
      let abertas = 0;
      await emParalelo(rotas, 4, async (rota) => {
        for (const { url, sem } of enderecos(rota, () => "A")) {
          if (sem) { semControle.push(`tela ${rota} (sem registro para [${sem}])`); break; }
          if (rota.includes("[")) {
            const dono = await chamar(adminA, "GET", url);
            if (dono.status < 300 && daA(dono.corpo)) abertas++; else semControle.push(`tela ${rota} → ${dono.status} ${dono.local}`);
          }
          const r = await chamar(adminB, "GET", url);
          if (daA(r.corpo)) falha("telas", `${url} mostra dado da A para a B`);
          if (r.status >= 500) notas.push(`tela ${url} → ${r.status}`);
        }
      });
      console.log(`telas: ${rotas.length} telas, ${abertas} de detalhe com o controle aberto`);
    }

    // o cliente do portal: o contato da B pede cada endereço do portal com os ids da A; e, inativo, perde o acesso
    if (partes.has("portal")) {
      const browser = await pw.chromium.launch();
      try {
        const [donoA, contatoB] = [await entrarNoPortal(browser, base, `portal.a@canario.exemplo`), await entrarNoPortal(browser, base, `portal.b@canario.exemplo`)];
        const apis = handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => h.metodo === "GET" && h.rota.startsWith("/api/portal/")).map((h) => h.rota);
        const telas = paginas(path.join(RAIZ, "app/(portal)")).filter((r) => !/login|senha|naoExiste/.test(r));
        let abertas = 0;
        for (const rota of [...apis, ...telas]) {
          const url = rota.split("/").map((seg, i, t) => (seg.startsWith("[") ? idCanario("A", seg === "[anexoId]" ? "OsAnexo" : seg === "[documentoId]" ? "ProjetoDocumento" : DO_PORTAL[t[i - 1]] ?? "OrdemServico") : seg)).join("/");
          const dono = await chamar(donoA.req, "GET", base + url), outro = await chamar(contatoB.req, "GET", base + url);
          if (dono.status < 300 && daA(textoDe(dono))) abertas++; else if (rota.includes("[")) semControle.push(`portal ${rota} → ${dono.status}`);
          if (daA(textoDe(outro)) || (/^image|pdf|zip/.test(outro.headers["content-type"] ?? "") && outro.status < 300 && rota.includes("["))) falha("portal", `${url} → ${outro.status} para o contato da outra empresa`);
          if (outro.status >= 500) notas.push(`portal ${url} → ${outro.status}`);
        }
        const id = idCanario("B", "ContatoCliente");
        await prisma.contatoCliente.update({ where: { id }, data: { ativo: false } });
        try {
          const r = await chamar(contatoB.req, "GET", `${base}/portal/dashboard`), a = await chamar(contatoB.req, "GET", `${base}/api/portal/equipamentos/x/foto`);
          if (r.status < 300 && r.corpo.includes(marcaCanario("B"))) falha("portal", "o contato inativo continua vendo o portal");
          if (a.status !== 401) falha("portal", `o contato inativo ainda passa na API do portal (${a.status})`);
        } finally { await prisma.contatoCliente.update({ where: { id }, data: { ativo: true } }); }
        console.log(`portal: ${apis.length} rotas e ${telas.length} telas, ${abertas} com o controle aberto; contato inativo conferido`);
      } finally { await browser.close(); }
    }

    // o link público da B não abre nada da A: nem a página, nem a foto ou o anexo da A pendurado no endereço da B
    if (partes.has("publico")) {
      const anonimo = await pw.request.newContext({ baseURL: base });
      const rotasDe = (dir, prefixo) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? rotasDe(path.join(dir, d.name), /^\(.*\)$/.test(d.name) ? prefixo : `${prefixo}/${d.name}`) : /^(page|route)\.tsx?$/.test(d.name) ? [prefixo] : []));
      const abertas = [...rotasDe(path.join(RAIZ, "app/(publico)"), ""), ...rotasDe(path.join(RAIZ, "app/api/publico"), "/api/publico"), "/api/qr/[token]/chamado"].filter((x) => x.includes("["));
      const daB = await tokensDe(prisma, "B");
      const filhos = MODELOS.filter((m) => /Foto|Anexo|Documento|Item|Arquivo|Imagem|Premiacao|Assinatura/.test(m.name)).map((m) => idCanario("A", m.name));
      const entrada = new Map();
      await emParalelo(abertas.filter((r) => r.split("[").length === 2), 4, async (rota) => {
        for (const t of daB) {
          const url = rota.replace(/\[\w+\]/, t);
          const r = await chamar(anonimo, "GET", url);
          const texto = textoDe(r);
          if (daA(texto) || texto.includes(idCanario("A", ""))) falha("publico", `${url} traz dado da A`);
          if (r.status < 300 && (texto.includes(marcaCanario("B")) || /^image|pdf|zip/.test(r.headers["content-type"] ?? ""))) entrada.set(rota, t);
        }
        if (!entrada.has(rota)) semControle.push(`público ${rota}`);
      });
      let trocas = 0;
      await emParalelo(abertas.filter((r) => r.split("[").length > 2), 4, async (rota) => {
        const pai = [...entrada].filter(([r]) => rota.startsWith(r)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
        const segs = rota.split("/");
        for (const t of pai ? [pai] : daB) for (const f of filhos) {
          let i = 0;
          const url = segs.map((s) => (s.startsWith("[") ? (i++ === 0 ? t : f) : s)).join("/");
          const r = await chamar(anonimo, "GET", url);
          trocas++;
          if (daA(textoDe(r)) || (r.status < 300 && /^image|pdf|zip/.test(r.headers["content-type"] ?? ""))) falha("publico", `${url} → ${r.status}: o link da B serve um registro da A`);
        }
      });
      // gravar pelo link da B com os ids da A no corpo
      const vistos = new Set(await linhasCruzadas(prisma, "B", "A"));
      const retratoA = await retrato(prisma, "A");
      let gravacoes = 0;
      for (const h of handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => h.metodo !== "GET" && /^\/api\/(publico|qr)\/.*\[token\]/.test(h.rota))) {
        const alvos = [...idsDoCorpo(h.arquivo)].map((c) => [c, alvoDoCampo(c)]).filter(([, a]) => a);
        const corpo = Object.fromEntries(alvos.map(([c, a]) => [c, c.endsWith("Ids") ? [idCanario("A", a)] : idCanario("A", a)]));
        for (const t of daB) {
          const r = await chamar(anonimo, h.metodo, h.rota.replace("[token]", t).replace(/\[\w+\]/g, idCanario("A", "AdmissaoDocumento")), { ...corpo, nome: "Robô de teste", descricao: "Pedido do robô de teste", motivo: "motivo do robô de teste", telefone: "11999990000" });
          gravacoes++;
          if (daA(r.corpo)) falha("publico", `${h.metodo} ${h.rota} → ${r.status} devolve dado da A`);
        }
      }
      for (const c of await linhasCruzadas(prisma, "B", "A")) if (!vistos.has(c)) falha("publico", `uma gravação pelo link da B guardou o vínculo com a A (${c})`);
      for (const [m, h] of await retrato(prisma, "A")) if (retratoA.get(m) !== h && !["TentativaAcesso", "AppMetrica"].includes(m)) falha("publico", `uma gravação pelo link da B mudou linha da A: ${m}`);
      await anonimo.dispose();
      console.log(`publico: ${abertas.length} endereços, ${entrada.size} abertos com o token da própria empresa; ${trocas} trocas de foto, anexo ou item; ${gravacoes} gravações`);
    }

    if (partes.has("busca")) {
      const TERMOS = ["GEMEO", "GEMEO Cliente", "GEMEO OrdemServico", "GEMEO Orcamento", "GEMEO Equipamento", "11444777000161", "CANARIO_A"];
      const filtros = ["q", "busca", "termo", "search", "numero", "nome", "cnpj", "documento", "cliente"];
      const rotas = [...handlers.filter((h) => h.metodo === "GET" && !h.rota.includes("[")).map((h) => h.rota), ...paginas(path.join(RAIZ, "app/(dashboard)")).filter((r) => !r.includes("[") && !r.startsWith("/admin"))];
      let achou = 0;
      await emParalelo(rotas.flatMap((r) => TERMOS.map((t) => [r, t])), 6, async ([rota, termo]) => {
        const r = await chamar(adminB, "GET", `${rota}?${filtros.map((f) => `${f}=${encodeURIComponent(termo)}`).join("&")}`);
        // o termo que a tela repete no campo de busca não conta
        const texto = termo.startsWith("CANARIO_A") ? "" : textoDe(r);
        if (texto.includes(idCanario("B", ""))) achou++;
        if (daA(texto) || textoDe(r).includes(idCanario("A", ""))) falha("busca", `${rota} com "${termo}" traz registro da A`);
        if (r.status >= 500) notas.push(`busca ${rota} com "${termo}" → ${r.status}`);
      });
      console.log(`busca: ${rotas.length} rotas e telas × ${TERMOS.length} termos; ${achou} respostas com registro da própria empresa`);
    }

    // as tarefas automáticas passam por todas as empresas numa volta só: o que uma gera não pode citar a outra
    if (partes.has("rotinas")) {
      const s = await pw.request.newContext({ baseURL: base, extraHTTPHeaders: { authorization: `Bearer ${SEGREDO_CRON}` } });
      const crons = handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => h.rota.startsWith("/api/cron/") || /^\/api\/(email\/processar-lembretes|fiscal\/reconciliar)$/.test(h.rota)).filter((h, i, t) => t.findIndex((x) => x.rota === h.rota) === i);
      const cruzadas = async () => [...(await linhasCruzadas(prisma, "B", "A")).map((c) => `B cita A: ${c}`), ...(await linhasCruzadas(prisma, "A", "B")).map((c) => `A cita B: ${c}`)];
      const vistos = new Set(await cruzadas());
      let rodaram = 0;
      for (const h of crons) {
        const r = await chamar(s, h.metodo, h.rota);
        if (r.status < 300) rodaram++; else semControle.push(`rotina ${h.rota} → ${r.status}`);
        for (const c of await cruzadas()) if (!vistos.has(c)) { vistos.add(c); falha("rotinas", `${h.rota}: ${c}`); }
      }
      await s.dispose();
      console.log(`rotinas: ${crons.length} tarefas, ${rodaram} rodaram com as duas empresas`);
    }

    // usuário inativo: a sessão que já estava aberta para de valer (API e tela) e o login novo é recusado
    if (partes.has("inativo")) {
      for (const p of PERFIS_CANARIO) {
        const email = emailCanario("B", p.id);
        const s = p.id === "administrador" ? adminB : await entrar("B", p.id);
        const antes = await chamar(s, "GET", "/api/empresa");
        if (antes.status !== 200) { semControle.push(`inativo ${p.id}: /api/empresa → ${antes.status}`); continue; }
        await prisma.usuario.updateMany({ where: { email }, data: { ativo: false } });
        try {
          const api = await chamar(s, "GET", "/api/empresa"), tela = await chamar(s, "GET", p.id === "tecnico" ? "/tecnico" : "/dashboard");
          if (api.status !== 401) falha("inativo", `${p.id}: a API ainda responde ${api.status}`);
          if (tela.status < 300 && tela.corpo.includes(marcaCanario("B"))) falha("inativo", `${p.id}: a tela ainda abre`);
          if (await entrar("B", p.id).then((x) => x.dispose().then(() => true), () => false)) falha("inativo", `${p.id}: o login ainda entra`);
        } finally { await prisma.usuario.updateMany({ where: { email }, data: { ativo: true } }); }
      }
      console.log(`inativo: ${PERFIS_CANARIO.length} perfis`);
    }

    if (partes.has("escrita")) {
      const escritas = handlers.filter((h) => h.metodo !== "GET" && !/\/(perfil|push|email|integracoes)(\/|$)/.test(h.rota));
      const campos = new Map(MODELOS.map((m) => [m.name, m]));
      // 1) endereço com ids da A: nenhuma linha da A pode mudar
      let antes = await retrato(prisma, "A");
      const comId = escritas.filter((h) => h.rota.includes("["));
      const conferir = async (rotulo) => {
        const depois = await retrato(prisma, "A");
        const mudou = [...depois].filter(([m, v]) => antes.get(m) !== v).map(([m]) => m).filter((m) => !["AppMetrica", "TentativaAcesso"].includes(m));
        antes = depois;
        if (mudou.length) falha("escrita", `${rotulo} mudou linha da A: ${mudou.join(", ")}`);
      };
      for (const h of comId) {
        const modelo = campos.get(modeloDoParametro(h.rota.replace(/^\/api/, ""), nomeParam(h.rota.split("/").filter((s) => nomeParam(s)).at(-1))) ?? "");
        const linhaB = modelo ? await linhaDe(prisma, modelo, "B") : {};
        for (const quem of [() => "A", (i, t) => (i === t - 1 ? "A" : "B")]) {
          for (const { url, sem } of enderecos(h.rota, quem)) {
            if (sem) continue;
            for (const corpo of [{}, { ...linhaB, id: undefined, ids: [idCanario("A", modelo?.name ?? "")], motivo: "motivo do robô de teste", confirmar: true }]) {
              const r = await chamar(adminB, h.metodo, url, corpo);
              if (r.status < 300) await conferir(`${h.metodo} ${url} (${r.status})`);
              if (daA(r.corpo)) falha("escrita", `${h.metodo} ${url} → ${r.status} devolve dado da A`);
            }
          }
          if (!/\[.*\[/.test(h.rota)) break;
        }
      }
      await conferir("alguma escrita com o endereço da A");
      console.log(`escrita pelo endereço: ${comId.length} métodos`);

      // 2) id da A no corpo: nenhuma linha da B pode passar a apontar para a A
      let tentadas = 0, gravaram = 0;
      const vistos = new Set(await linhasCruzadas(prisma, "B", "A"));
      for (const h of escritas.filter((x) => x.metodo !== "DELETE")) {
        const citados = idsDoCorpo(h.arquivo);
        const semApi = h.rota.replace(/^\/api/, "");
        const modelo = campos.get(modeloDoParametro(semApi, "id") ?? modeloDoParametro(`${semApi}/`, "id") ?? "") ?? null;
        const baseB = { ...(modelo ? await linhaDe(prisma, modelo, "B") : {}) };
        const alvos = [...citados].map((c) => [c, alvoDoCampo(c)]).filter(([, a]) => a);
        for (const { url, sem } of enderecos(h.rota, () => "B").slice(0, 30)) {
          if (sem) continue;
          for (const [campo, alvo] of alvos) {
            const id = idCanario("A", alvo);
            const r = await chamar(adminB, h.metodo, url, { ...baseB, id: undefined, [campo]: campo.endsWith("Ids") ? [id] : id });
            tentadas++;
            if (daA(r.corpo)) falha("escrita", `${h.metodo} ${url} com ${campo} da A → ${r.status} devolve dado da A`);
            if (r.status >= 300) continue;
            gravaram++;
            for (const c of await linhasCruzadas(prisma, "B", "A")) if (!vistos.has(c)) { vistos.add(c); falha("escrita", `${h.metodo} ${url} com ${campo} da A grava o vínculo (${c})`); }
          }
        }
      }
      console.log(`escrita pelo corpo: ${tentadas} tentativas, ${gravaram} aceitas pela rota`);
    }
  } finally {
    await prisma.$disconnect();
    await servidor.parar();
  }
  fs.mkdirSync(saida, { recursive: true });
  fs.writeFileSync(path.join(saida, `isolamento-${[...partes].join("-")}.json`), JSON.stringify({ achados, semControle: [...new Set(semControle)].sort(), notas: [...new Set(notas)].sort() }, null, 1));
  console.log(`${achados.length} achados; ${new Set(semControle).size} rotas sem controle; ${new Set(notas).size} notas (erro 500). Detalhe em tests/robo/saida.`);
  process.exitCode = achados.length ? 1 : 0;
}

async function linhaDe(prisma, modelo, k) {
  const d = prisma[modelo.name[0].toLowerCase() + modelo.name.slice(1)];
  const id = modelo.fields.find((f) => f.isId);
  const l = await d.findUnique({ where: { [id?.name ?? "id"]: idCanario(k, modelo.name) } }).catch(() => null);
  if (!l) return {};
  return Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(l, (_, v) => (typeof v === "bigint" ? Number(v) : v)))).filter(([c, v]) => v !== null && !["empresaId", "criadoEm", "atualizadoEm", "senha"].includes(c)));
}

/** "unidadeId" → Unidade; "ordemServicoIds" → OrdemServico; "osId" → OrdemServico. Sem modelo = não é vínculo. */
function alvoDoCampo(campo) {
  const n = campo.replace(/Ids?$/, "");
  const apelidos = { os: "OrdemServico", ordem: "OrdemServico", ordens: "OrdemServico", atividade: "AtividadeOs", colaborador: "Tecnico", vendedor: "Usuario", responsavel: "Usuario", comprador: "Usuario", atendente: "Usuario", categoria: "CategoriaFinanceira", conta: "ContaBancaria", banco: "ContaBancaria", local: "Unidade", obra: "Projeto", formulario: "FormularioTemplate", checklist: "ChecklistModelo", kit: "KitMaterial", tipoEquipamento: "TipoEquipamentoCustom", template: "ChecklistTemplate", pedidoCompra: "PedidoCompraInterno", pedido: "PedidoCompraInterno", perfil: "PerfilAcesso", perfilAcesso: "PerfilAcesso", contato: "ContatoCliente", contaDestino: "ContaBancaria", contaOrigem: "ContaBancaria", competencia: "TipoOs", marcador: "OsMarcador", categoriaPai: "CategoriaFinanceira", centro: "CentroCusto" };
  if (apelidos[n]) return apelidos[n];
  const nome = n[0].toUpperCase() + n.slice(1);
  return MODELOS.some((m) => m.name === nome && m.fields.some((f) => f.isId)) && nome !== "Empresa" ? nome : null;
}

main().catch((e) => { console.error(e); process.exit(2); });
