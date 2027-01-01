import { NextRequest, NextResponse } from "next/server";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { ErroPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import { aplicarAjustes, lerAjustes } from "@/lib/importacao/ajustes";
import { defPara, notaSaldoInicial } from "@/lib/importacao/entidades";
import { analisar, colunasDaLeitura, ErroColunas, ErroImportacao, escolherAba, lerLigacoes, MAX_BYTES_IMPORTACAO, type Analise } from "@/lib/importacao/motor";
import { ocuparPrincipal } from "@/lib/importacao/local-principal";
import { avisarMesFechado } from "@/lib/importacao/mes-fechado-server";
import { carregarContexto, conferirEmailsUnicos, conferirObrigatoriosCliente, ErroGravacao, gravarImportacao, textoComErros } from "@/lib/importacao/servidor";
import { compararComOFrivo } from "@/lib/importacao/comparar-server";
import { exigirImportacao, type Ctx } from "@/lib/importacao/rotas";
import { ehArquivoXml, MAX_ARQUIVOS_XML, tabelaDosXml, type XmlRecusado } from "@/lib/importacao/xml-nfe";
import { notaClientesInativos } from "@/lib/importacao/entidades";
import type { Tabela } from "@/lib/folha/planilha";
import { prisma } from "@/lib/prisma";

/**
 * Importação em massa por planilha (clientes, unidades, contatos, equipamentos, fornecedores, serviços, produtos, estoque, colaboradores, veículos) — motor único.
 * - etapa=previa: analisa e devolve o que vai acontecer (nada é gravado);
 * - etapa=confirmar: analisa o arquivo DE NOVO e grava TUDO numa transação só. Uma linha com erro (na análise ou ao gravar): nada entra.
 * - ligacoes (opcional, JSON): o de-para escolhido na tela (coluna do modelo → coluna da planilha),
 *   para aceitar a planilha exportada de outro sistema sem renomear colunas. Faltando coluna
 *   obrigatória, o 400 traz o cabeçalho da planilha (`ligar`) para a tela ligar as colunas.
 * - ajustes (opcional, JSON): o que foi corrigido na prévia (lib/importacao/ajustes), nas duas etapas.
 * Empresa sempre da sessão; criar exige a permissão de criar; atualizar duplicados, a de editar.
 * Clientes também pelos XML das NF-e de venda (`arquivo` repetido, um por nota; lib/importacao/xml-nfe): o destinatário
 * de cada nota vira uma linha da mesma planilha, e o resto é igual (prévia, chave CNPJ/CPF, lote com desfazer). Os XML
 * que não servem (nota de compra, de outra empresa, sem destinatário) ficam de fora com o motivo (`xmlRecusados`).
 */
export const maxDuration = 300;

/** Sem os dados convertidos: só o que a tela mostra */
const paraTela = (a: Analise) => ({ ...a, contasVistas: undefined, linhas: a.linhas.map(({ dados: _d, existenteId: _e, chave: _c, ...l }) => l) });

export async function POST(req: NextRequest, ctx: Ctx) {
  const inicio = Date.now();
  const g = await exigirImportacao(ctx);
  if (!g.ok) return g.resposta;
  const def = defPara(g.entidade, g.permitido, g.papel);

  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((a): a is File => a instanceof Blob);
  const arquivo = arquivos[0];
  if (!form || !arquivo) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx, .xls ou .csv)." }, { status: 400 });
  const total = arquivos.reduce((s, a) => s + a.size, 0);
  if (total > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: arquivos.length > 1 ? "Os arquivos passam de 5 MB juntos: envie em partes." : "Arquivo maior que 5 MB." }, { status: 400 });
  const confirmar = form.get("etapa") === "confirmar";
  // Clientes pelos XML das notas: todos os arquivos XML (misturar com planilha não vale)
  const xml = g.entidade === "clientes" && arquivos.some((a) => ehArquivoXml(a.name ?? "", a.type));
  if (xml && !arquivos.every((a) => ehArquivoXml(a.name ?? "", a.type))) return NextResponse.json({ erro: "Envie só os XML das notas, ou só a planilha." }, { status: 400 });
  if (xml && arquivos.length > MAX_ARQUIVOS_XML) return NextResponse.json({ erro: `No máximo ${MAX_ARQUIVOS_XML} XML por vez: envie em partes.` }, { status: 400 });
  if (!xml && arquivos.length > 1) return NextResponse.json({ erro: "Envie uma planilha por vez." }, { status: 400 });
  let xmlRecusados: XmlRecusado[] = [];

  let analise: Analise;
  try {
    let tabela: Tabela;
    let ligacoes: ReturnType<typeof lerLigacoes>;
    if (xml) {
      const empresa = await prisma.empresa.findUnique({ where: { id: g.empresaId }, select: { cnpj: true } });
      const lidos = await Promise.all(arquivos.map(async (a) => ({ nome: a.name || "nota.xml", texto: await a.text() })));
      const r = tabelaDosXml(lidos, empresa?.cnpj);
      xmlRecusados = r.recusados;
      if (r.tabela.length < 2) return NextResponse.json({ erro: "Nenhum XML trouxe cliente para importar.", xmlRecusados }, { status: 400 });
      tabela = r.tabela;
    } else {
      ligacoes = lerLigacoes(form.get("ligacoes"), colunasDaLeitura(def));
      tabela = escolherAba(lerPlanilhaAbas(Buffer.from(await arquivo.arrayBuffer()), arquivo.name ?? "", MAX_BYTES_IMPORTACAO), def, ligacoes);
    }
    // O que a pessoa corrigiu na prévia (linha acertada ou retirada, coluna com o mesmo valor): entra antes da análise
    ({ tabela, ligacoes } = aplicarAjustes(tabela, colunasDaLeitura(def), ligacoes, lerAjustes(form.get("ajustes"), colunasDaLeitura(def))));
    const contexto = await carregarContexto(g.entidade, g.empresaId, g.podeAtualizar, g.permitido);
    analise = analisar(tabela, def, contexto, ligacoes);
    // E-mail que é login (colaborador com acesso ao app, contato com portal): a mesma checagem da ficha, já na prévia
    // SEG-02: e trocar o e-mail de um login do app exige a permissão de dar acesso (quem importa: g.ator)
    analise = await conferirEmailsUnicos(g.entidade, analise, g.empresaId, g.ator);
    // CF-01: os campos que a empresa exige no cadastro de clientes (só nas linhas que criam)
    analise = await conferirObrigatoriosCliente(g.entidade, analise, g.empresaId);
    if (g.entidade === "clientes") analise = { ...analise, nota: notaClientesInativos(analise.linhas) };
    // Local no endereço do "Principal" criado com o cliente: ocupa o lugar dele, sem criar um segundo
    analise = await ocuparPrincipal(g.entidade, analise, g.empresaId);
    // Por cima do que já está (mudança de sistema em duas vezes): igual fica de fora; diferente diz o que muda
    analise = await compararComOFrivo(g.entidade, analise, g.empresaId);
    // Mês fechado: a receita e a despesa entram com o aviso; a já baixada com data dentro dele é erro
    if (g.entidade === "receitas" || g.entidade === "despesas") analise = (await avisarMesFechado(g.empresaId, analise)).analise;
  } catch (e) {
    if (e instanceof ErroColunas) return NextResponse.json({ erro: e.message, ligar: e.ligar }, { status: 400 });
    if (e instanceof ErroPlanilha || e instanceof ErroImportacao) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }

  // Prévia: sem os dados convertidos (só o que a tela mostra)
  if (!confirmar) {
    return NextResponse.json({
      podeAtualizar: g.podeAtualizar,
      ...(xml && { xmlRecusados }),
      analise: { ...paraTela(analise), ...(g.entidade === "estoque" && { nota: notaSaldoInicial(analise.linhas, g.usuarioNome) }) },
    });
  }
  // Tudo ou nada: com uma linha em erro, nenhuma entra (a prévia mostra quais e o que corrigir)
  if (analise.resumo.erros > 0)
    return NextResponse.json({ erro: textoComErros(analise.resumo.erros), analise: paraTela(analise) }, { status: 400 });
  if (analise.resumo.criar + analise.resumo.atualizar === 0)
    return NextResponse.json({
      erro: (analise.resumo.fora ?? 0) > 0 ? "Nada para importar: tudo já está no Frivo." : "Nenhuma linha para gravar: confira a planilha e envie de novo.",
    }, { status: 400 });

  // Toda importação confirmada vira um lote (Implantação › Importações), com o nome do arquivo
  const nomeLote = xml ? (arquivos.length === 1 ? arquivo.name || "nota.xml" : `${arquivos.length} XML de NF-e`) : arquivo.name ?? "planilha";
  // Cadastro único, fase 2: quem só tem o outro tipo ganha a etiqueta que falta ao gravar (permissão da sessão)
  const marcar = { usuarioId: g.usuarioId, usuarioNome: g.usuarioNome, podeFornecedor: podePerfilFornecedor(g.permitido), podeCliente: g.permitido("clientes", "criar") };
  // comErro e erros: sempre vazios quando grava (o formato da resposta não muda)
  try {
    const r = await gravarImportacao(g.entidade, analise, g.empresaId, { usuarioId: g.usuarioId, arquivo: nomeLote, inicio, marcar, podeCancelarOs: g.permitido("ordens", "excluir") });
    return NextResponse.json({ ok: true, criados: r.criados, atualizados: r.atualizados, comErro: 0, erros: [], fora: r.fora, observacoes: r.observacoes, avisos: r.avisos, loteId: r.loteId, custosIniciais: r.custosIniciais });
  } catch (e) {
    if (e instanceof ErroGravacao) return NextResponse.json({ erro: e.message, linha: e.linha?.linha }, { status: 409 });
    throw e;
  }
}
