/**
 * Importar os contracheques do contador na Folha do mês (docs/folha-no-financeiro.md): enviar, conferir e confirmar. TODA
 * função recebe o empresaId da sessão e filtra por ele; quem chama já conferiu "Financeiro › Custo de pessoal".
 *
 * A prévia não tem conta própria: ela põe os contracheques lidos na foto do mês e usa a mesma montarPrevia de Gerar contas a
 * pagar. Confirmar lê o arquivo de novo, no servidor, e só grava se o total é o que a pessoa conferiu.
 */
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { CATEGORIA_CONTRACHEQUE, ROTULO_CONTRACHEQUE } from "@/lib/colaborador/documentos";
import { digitos } from "@/lib/documento";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { casarContracheque } from "@/lib/folha/contracheque/casar";
import { MODELOS, problemasDoContracheque, type Contracheque } from "@/lib/folha/contracheque/leitura";
import { contrachequesDoMes } from "@/lib/folha/contracheque/mes-server";
import { MSG_PDF_NAO_ABRE, pedacosDoPdf, separarPaginas } from "@/lib/folha/contracheque/pdf-server";
import {
  MSG_CONFERENCIA_MUDOU, MSG_FOLHA_FECHADA, MSG_NENHUM_ESCOLHIDO, MSG_SEM_CONTRACHEQUE, MSG_SEM_TEXTO, type Escolhas, type PaginaDaPrevia, type PreviaContracheques,
} from "@/lib/folha/contracheque/previa";
import { jaNoContracheque, resumoDasRubricas } from "@/lib/folha/contracheque/rubricas";
import { bonusDaFoto, itensForaDoContracheque, linhaDePessoa, type ContrachequeDaFoto, type FotoDoColaborador, type LinhaDaFolha } from "@/lib/folha/financeiro";
import { lerPrevia, type QuemLanca } from "@/lib/folha/financeiro-server";
import { motivoNaoFecharMes } from "@/lib/folha/fechamento";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";
import { travarMesDaFolha } from "@/lib/folha/server";
import { formatarCpfCnpj, formatarData, formatarMoeda } from "@/lib/utils";

const cent = (v: number | null | undefined) => Math.round((v ?? 0) * 100);
const soma = (xs: readonly number[]) => xs.reduce((s, x) => s + cent(x), 0) / 100;
const mesDe = (c: string) => rotuloMes(c).toLowerCase();

/* ───────── A leitura ───────── */

interface Lida { chave: string; arquivo: number; pagina: number; modelo: string; lidos: Contracheque[] }

/** Lê os arquivos e recusa o que não é desta empresa, deste mês ou da folha mensal */
async function lerArquivos(empresaId: string, competencia: string, arquivos: readonly Uint8Array[]): Promise<{ lidas: Lida[]; semContracheque: number[] }> {
  const lidas: Lida[] = [], semContracheque: number[] = [];
  let comTexto = false;
  for (const [arquivo, bytes] of arquivos.entries()) {
    const paginas = await pedacosDoPdf(bytes);
    if (!paginas) throw new ErroConta(422, MSG_PDF_NAO_ABRE);
    for (const [i, pedacos] of paginas.entries()) {
      if (!pedacos.length) continue;
      comTexto = true;
      const modelo = MODELOS.find((m) => m.reconhece(pedacos)), lidos = modelo?.ler(pedacos) ?? [];
      if (lidos.length) lidas.push({ chave: `${arquivo}:${i + 1}`, arquivo, pagina: i + 1, modelo: modelo!.id, lidos }); else semContracheque.push(i + 1);
    }
  }
  if (!comTexto) throw new ErroConta(422, MSG_SEM_TEXTO);
  if (!lidas.length) throw new ErroConta(422, MSG_SEM_CONTRACHEQUE);
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } });
  const cnpj = digitos(empresa?.cnpj), todos = lidas.flatMap((l) => l.lidos);
  const deOutra = todos.find((c) => c.cnpj !== cnpj);
  if (deOutra) throw new ErroConta(422, deOutra.cnpj ? `O arquivo é do CNPJ ${formatarCpfCnpj(deOutra.cnpj)}. O desta empresa é ${formatarCpfCnpj(cnpj)}.` : "O CNPJ da empresa não está no arquivo. Envie a Folha Mensal do contador.");
  if (todos.some((c) => !c.mensal)) throw new ErroConta(422, "O arquivo não é da Folha Mensal. Envie só a folha do mês.");
  const deOutroMes = todos.find((c) => c.competencia !== competencia);
  if (deOutroMes) throw new ErroConta(422, deOutroMes.competencia ? `O arquivo é de ${mesDe(deOutroMes.competencia)}. Esta é a folha de ${mesDe(competencia)}.` : "O mês não está no arquivo. Envie a Folha Mensal do contador.");
  return { lidas, semContracheque };
}

/* ───────── A prévia ───────── */

export interface PedidoContracheques { empresaId: string; competencia: string; arquivos: readonly Uint8Array[]; escolhas: Escolhas; /** Mantém o contracheque de quem não está neste arquivo */ manterAnteriores: boolean }

const paraFoto = (c: Contracheque): ContrachequeDaFoto => ({ id: "", vencimentos: c.vencimentos ?? 0, descontos: c.descontos ?? 0, liquido: c.liquido ?? 0, fgts: c.fgts, rubricas: c.rubricas });

function diferencasDe(c: Contracheque, p: { salario: unknown; dataAdmissao: Date | null }, f: FotoDoColaborador | undefined): string[] {
  const ds: string[] = [];
  if (c.salarioBase !== null && cent(c.salarioBase) !== cent(Number(p.salario ?? 0))) ds.push(`Salário: ${formatarMoeda(c.salarioBase)} no arquivo, ${formatarMoeda(Number(p.salario ?? 0))} no Frivo`);
  const admissao = p.dataAdmissao?.toISOString().slice(0, 10) ?? null;
  if (c.admissao && c.admissao !== admissao) ds.push(`Admissão: ${formatarData(`${c.admissao}T12:00:00Z`)} no arquivo, ${admissao ? formatarData(`${admissao}T12:00:00Z`) : "em branco"} no Frivo`);
  if (!f) return ds;
  // O que está lançado no Frivo e o contracheque não trouxe não some calado: o líquido do contador vale, e a pessoa vê
  const r = resumoDasRubricas(c.rubricas);
  if (cent(f.horasExtras) > 0 && !cent(r.extras)) ds.push(`Horas extras de ${formatarMoeda(f.horasExtras)} no Frivo, nenhuma no arquivo`);
  for (const i of f.fixos ?? []) if (jaNoContracheque(i.nome, c.rubricas)) ds.push(`${i.nome}: já está no arquivo`);
  if (cent(f.bonus) > 0 && !bonusDaFoto({ ...f, contracheque: paraFoto(c) })) ds.push("Bônus: já está no arquivo");
  if (cent(r.adiantamento) > 0) ds.push(`Adiantamento de salário de ${formatarMoeda(r.adiantamento)} já descontado no arquivo`);
  return ds;
}

async function analisar(p: PedidoContracheques) {
  const { empresaId, competencia, escolhas } = p;
  const futuro = motivoNaoFecharMes(competencia, competenciaAtual());
  if (futuro) throw new ErroConta(400, futuro);
  if (await prisma.folhaSnapshot.count({ where: { empresaId, competencia } })) throw new ErroConta(409, MSG_FOLHA_FECHADA);
  const { lidas, semContracheque } = await lerArquivos(empresaId, competencia, p.arquivos);
  const [base, gravados, codigos] = await Promise.all([
    lerPrevia(empresaId, competencia, new Map()), prisma.folhaContracheque.findMany({ where: { empresaId, competencia }, select: { colaboradorId: true, modelo: true, codigo: true } }),
    prisma.folhaCodigoContador.findMany({ where: { empresaId, modelo: { in: [...new Set(lidas.map((l) => l.modelo))] } }, select: { modelo: true, codigo: true, nome: true, colaboradorId: true } }),
  ]);
  const fotos = new Map(base.fotos.map((f) => [f.colaboradorId, f]));
  const pessoas = base.fotos.map((f) => ({ id: f.colaboradorId, nome: f.nome }));
  const cadastro = new Map((await prisma.tecnico.findMany({ where: { empresaId, id: { in: pessoas.map((x) => x.id) } }, select: { id: true, salario: true, dataAdmissao: true } })).map((t) => [t.id, t]));

  /* De quem é cada página, e se ela entra */
  const donos = new Map<string, string>();
  const entram: { lida: Lida; c: Contracheque; colaboradorId: string }[] = [];
  const paginas = lidas.map((lida): PaginaDaPrevia & { c: Contracheque } => {
    const c = lida.lidos[0], escolha = escolhas[lida.chave];
    const achado = casarContracheque(c, pessoas, codigos.filter((x) => x.modelo === lida.modelo));
    const escolhido = escolha?.colaboradorId && fotos.has(escolha.colaboradorId) ? escolha.colaboradorId : null;
    const pulada = escolha?.colaboradorId === "";
    const colaboradorId = pulada ? null : escolhido ?? achado.colaboradorId;
    // Duas pessoas na mesma página: o PDF de uma levaria o da outra junto
    const recusa = lida.lidos.length > 1 ? (new Set(lida.lidos.map((x) => x.codigo)).size > 1 ? "Mais de uma pessoa na mesma página. Peça uma página por pessoa." : "As duas vias da página têm valores diferentes.") : null;
    const problemas = problemasDoContracheque(c);
    if (colaboradorId && !recusa && donos.has(colaboradorId)) problemas.push(`${fotos.get(colaboradorId)!.nome} já tem outra página neste arquivo.`);
    const repetida = !!colaboradorId && donos.has(colaboradorId);
    const pode = !!colaboradorId && !recusa && !repetida && c.liquido !== null;
    const entra = pode && (!problemas.length || !!escolha?.mesmoAssim);
    if (colaboradorId && !recusa && !repetida) donos.set(colaboradorId, lida.chave);
    if (entra) entram.push({ lida, c, colaboradorId: colaboradorId! });
    return {
      c, chave: lida.chave, pagina: lida.pagina, codigo: c.codigo, nome: c.nome, cargo: c.cargo, colaboradorId, parecidos: "parecidos" in achado ? achado.parecidos : [achado.colaboradorId], entra, pulada, problemas, aceitaMesmoAssim: pode && problemas.length > 0, recusa,
      liquido: c.liquido, frivo: null, somam: [], adiantamento: 0, aPagar: null, diferencas: [],
    };
  });

  /* O contracheque de antes: o da pessoa e o do mesmo código saem; o dos outros fica ou sai, pela escolha da tela */
  const novos = new Set(entram.map((e) => e.colaboradorId)), codigosNovos = new Set(entram.map((e) => `${e.lida.modelo}|${e.c.codigo}`));
  const deFora = gravados.filter((g) => !novos.has(g.colaboradorId) && !codigosNovos.has(`${g.modelo}|${g.codigo}`)).map((g) => g.colaboradorId);
  const mantidos = p.manterAnteriores ? await contrachequesDoMes(empresaId, competencia) : new Map<string, ContrachequeDaFoto>();
  const simulados = new Map([...deFora.flatMap((id) => (mantidos.has(id) ? [[id, mantidos.get(id)!] as const] : [])), ...entram.map((e) => [e.colaboradorId, paraFoto(e.c)] as const)]);
  const depois = await lerPrevia(empresaId, competencia, simulados);

  /* Os valores lado a lado */
  const daPessoa = (linhas: readonly LinhaDaFolha[]) => new Map(linhas.filter(linhaDePessoa).map((l) => [l.colaboradorId!, l]));
  const antes = daPessoa(base.tela.previa.linhas), agora = daPessoa(depois.tela.previa.linhas);
  for (const pg of paginas) {
    if (!pg.colaboradorId) continue;
    const f = fotos.get(pg.colaboradorId)!, cc = { ...f, contracheque: paraFoto(pg.c) }, bonus = bonusDaFoto(cc);
    const somam = [...itensForaDoContracheque(f.fixos ?? [], cc.contracheque).map(({ nome, valor }) => ({ nome, valor })), ...(cent(bonus) > 0 ? [{ nome: "Bônus", valor: bonus }] : [])];
    pg.frivo = Math.max(0, soma([antes.get(f.colaboradorId)?.valorFolha ?? 0, -soma(somam.map((s) => s.valor))]));
    pg.diferencas = diferencasDe(pg.c, cadastro.get(f.colaboradorId)!, f);
    if (!pg.entra) continue;
    const l = agora.get(f.colaboradorId);
    pg.somam = somam;
    pg.adiantamento = l && !cent(l.contracheque?.adiantamento) ? l.vale : 0;
    pg.aPagar = l ? (l.lancada ? l.lancada.valor : l.valor) : 0;
    if (l?.lancada) pg.diferencas.push(`A conta ${l.lancada.numero} já existe e não muda`);
    else if (l?.manuais.length) pg.diferencas.push(`Já lançado à mão neste mês: ${l.manuais.map((m) => `${m.numero} (${formatarMoeda(m.valor)})`).join(", ")}`);
  }
  const guia = (previa: typeof base.tela.previa, item: "FGTS" | "INSS") => previa.linhas.find((l) => l.chave === item)?.valorFolha ?? 0;
  const guias = ([["FGTS", "FGTS"], ["INSS", "INSS"]] as const).map(([item, nome]) => ({ nome, antes: guia(base.tela.previa, item), depois: guia(depois.tela.previa, item) })).filter((g) => g.antes || g.depois);
  const nome = (id: string) => fotos.get(id)?.nome ?? "";
  const comPagina = new Set(paginas.flatMap((pg) => (pg.colaboradorId ? [pg.colaboradorId] : [])));
  const previa: PreviaContracheques = {
    competencia, pessoas, semContracheque, guias, paginas: paginas.map(({ c: _c, ...pg }) => pg),
    soNoFrivo: base.fotos.filter((f) => f.regime === "CLT" && cent(f.base) > 0 && !comPagina.has(f.colaboradorId) && !deFora.includes(f.colaboradorId)).map((f) => ({ id: f.colaboradorId, nome: f.nome, valor: antes.get(f.colaboradorId)?.valorFolha ?? 0 })),
    anteriores: deFora.filter((id) => fotos.has(id)).map((id) => ({ id, nome: nome(id) })),
    resumo: {
      entram: entram.length, perguntas: paginas.filter((pg) => !pg.colaboradorId && !pg.pulada && !pg.recusa).length,
      naoFecham: paginas.filter((pg) => pg.colaboradorId && !pg.entra && !pg.recusa).length, total: soma(paginas.map((pg) => pg.aPagar ?? 0)),
    },
  };
  return { previa, entram };
}

export const previaContracheques = async (p: PedidoContracheques): Promise<PreviaContracheques> => (await analisar(p)).previa;

/* ───────── Confirmar ───────── */

export async function importarContracheques(p: PedidoContracheques & { /** O total que a tela mostrou */ total: number; quem: QuemLanca }): Promise<{ importados: number; total: number }> {
  const { empresaId, competencia, quem } = p;
  const { previa, entram } = await analisar(p);
  if (!entram.length) throw new ErroConta(400, MSG_NENHUM_ESCOLHIDO);
  if (cent(previa.resumo.total) !== cent(p.total)) throw new ErroConta(409, MSG_CONFERENCIA_MUDOU);
  const pdfs = new Map<string, Uint8Array>();
  for (const [i, bytes] of p.arquivos.entries()) {
    const separadas = await separarPaginas(bytes, entram.filter((e) => e.lida.arquivo === i).map((e) => e.lida.pagina));
    if (!separadas) throw new ErroConta(422, MSG_PDF_NAO_ABRE);
    for (const [n, b] of separadas) pdfs.set(`${i}:${n}`, b);
  }
  const mes = mesDe(competencia);
  await prisma.$transaction(async (tx) => {
    await travarMesDaFolha(tx, empresaId, competencia);
    if (await tx.folhaSnapshot.count({ where: { empresaId, competencia } })) throw new ErroConta(409, MSG_FOLHA_FECHADA);
    const novos = entram.map((e) => e.colaboradorId);
    const saem = await tx.folhaContracheque.findMany({
      where: { empresaId, competencia, ...(p.manterAnteriores && { OR: [{ colaboradorId: { in: novos } }, ...entram.map((e) => ({ modelo: e.lida.modelo, codigo: e.c.codigo }))] }) }, select: { id: true, documentoId: true },
    });
    // O PDF substituído sai da ficha com rastro, como todo documento do colaborador
    await tx.colaboradorDocumento.updateMany({
      where: { id: { in: saem.flatMap((s) => (s.documentoId ? [s.documentoId] : [])) }, excluidoEm: null, colaborador: { empresaId } }, data: { excluidoEm: new Date(), excluidoPorId: quem.id },
    });
    await tx.folhaContracheque.deleteMany({ where: { empresaId, id: { in: saem.map((s) => s.id) } } });
    for (const { lida, c, colaboradorId } of entram) {
      const pdf = pdfs.get(lida.chave)!;
      const doc = await tx.colaboradorDocumento.create({
        data: {
          colaboradorId, tipo: CATEGORIA_CONTRACHEQUE, categoria: CATEGORIA_CONTRACHEQUE, origem: "FOLHA", nome: `${ROTULO_CONTRACHEQUE} de ${mes}.pdf`,
          arquivoUrl: `data:application/pdf;base64,${Buffer.from(pdf).toString("base64")}`, arquivoTipo: "application/pdf", tamanho: pdf.length, criadoPorId: quem.id,
        }, select: { id: true },
      });
      const nome = c.nome.slice(0, 120), chave = { empresaId, modelo: lida.modelo, codigo: c.codigo };
      await tx.folhaContracheque.create({
        data: {
          ...chave, colaboradorId, competencia, nome, vencimentos: c.vencimentos ?? 0, descontos: c.descontos ?? 0, liquido: c.liquido!, salarioBase: c.salarioBase, baseInss: c.baseInss, baseFgts: c.baseFgts, fgts: c.fgts, baseIrrf: c.baseIrrf,
          rubricas: c.rubricas as object[], documentoId: doc.id, importadoPorNome: quem.nome,
        },
      });
      if (c.codigo) await tx.folhaCodigoContador.upsert({ where: { empresaId_modelo_codigo: chave }, create: { ...chave, colaboradorId, nome }, update: { colaboradorId, nome } });
    }
    await registrarTrilha({ empresaId, usuarioId: quem.id, grupo: "FOLHA", acao: "Importou os contracheques de", nome: mes, mudancas: [`Colaboradores: ${entram.length}`] }, tx);
  }, { timeout: 60_000, maxWait: 10_000 });
  return { importados: entram.length, total: previa.resumo.total };
}

/** O PDF do contracheque de uma pessoa, pela Folha do mês */
export async function pdfDoContracheque(empresaId: string, id: string): Promise<{ nome: string; conteudo: string } | null> {
  const c = await prisma.folhaContracheque.findFirst({ where: { id, empresaId }, select: { documento: { select: { nome: true, arquivoUrl: true, excluidoEm: true } } } });
  return c?.documento?.arquivoUrl && !c.documento.excluidoEm ? { nome: c.documento.nome, conteudo: c.documento.arquivoUrl } : null;
}
