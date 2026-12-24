import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { ajusteEmAberto } from "@/lib/orcamentos/ajuste";
import { orcamentoParaOFormulario } from "@/lib/orcamentos/inicial-server";
import { responsaveisTecnicos } from "@/lib/rt/responsaveis-server";
import { regraIssOrcamento } from "@/lib/orcamentos/iss-orcamento-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { linhasParaOEditor } from "@/lib/ia/orcamento/itens-server";
import { vendaParaOFormulario } from "@/lib/orcamentos/venda-server";
import { limiteAoEditar } from "@/lib/orcamentos/aprovacao-desconto-server";
import { conferirEdicaoDaVenda } from "@/lib/orcamentos/editar-venda-server";
import { VendaSemEdicao } from "@/components/orcamento/venda-sem-edicao";
import { statusReabreAoSalvar } from "@/lib/orcamentos/reabrir";
import { emailConfigAtiva } from "@/lib/email";

export const metadata: Metadata = { title: "Editar orçamento" };

export default async function EditarOrcamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ documentos?: string; venda?: string }>;
}) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // COM-1: "Ver só os próprios" — o registro de outro vendedor não existe para esta pessoa
  if (!(await noEscopo(session.user, "orcamento", id))) notFound();
  // auditoria 05/12, O4: sem "Orçamentos › Editar" volta para o detalhe, como /orcamentos/novo volta para a lista
  if (!pode(session.user.permissoes, "orcamentos", "editar", session.user.role)) redirect(`/orcamentos/${id}`);
  const empresaId = session.user.empresaId;

  // "Orçamentos › Ver custo e margem": sem ela, o custo dos materiais NÃO vai ao navegador (o salvar recalcula no servidor)
  const gravado = await orcamentoParaOFormulario(empresaId, id, { verCusto: podeVerCusto(session.user) });
  if (!gravado) notFound();
  const { inicial } = gravado;

  // "Criar venda" (lista): o rascunho ou o orçamento aprovado abre como venda, já preenchido
  const podeAprovar = pode(session.user.permissoes, "orcamentos", "aprovar", session.user.role);
  const criarVenda = sp.venda === "1" && inicial.tipo === "COMUM" && !inicial.dataVenda && podeAprovar;
  let aprovada: { travaItens: string | null } | undefined;
  // Já enviado ou recusado: abre direto, e o Salvar devolve a Rascunho (como no Conta Azul)
  const reabre = !criarVenda && statusReabreAoSalvar(gravado.status);
  if (gravado.status !== "RASCUNHO" && !reabre) {
    // A venda aprovada se edita enquanto não há nota nem recebimento; o orçamento aprovado, só ao criar a venda
    if (gravado.status !== "APROVADO" || !podeAprovar || !(inicial.dataVenda || criarVenda)) redirect(`/orcamentos/${id}`);
    const { motivo, travaItens } = await conferirEdicaoDaVenda(empresaId, id);
    if (motivo) return <VendaSemEdicao id={id} codigo={inicial.codigo} motivo={motivo} />;
    aprovada = { travaItens };
  }

  const [clientes, servicos, produtos, tecnicos, termoTemplates, regraIss] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({
      where: { empresaId, ativo: true, ...SERVICO_VENDIDO },
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true, _count: { select: { materiais: true } } },
      orderBy: { nome: "asc" },
    }),
    prisma.produto.findMany({
      where: { empresaId, ativo: true },
      // A unidade de uso vai junto: os materiais do orçamento digitam e mostram nela (lib/estoque/unidade-uso)
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, unidadeUso: true, fatorUso: true, valorPadrao: true, uso: true, codigoOrigem: true, tabelaExclusivaId: true },
      orderBy: { nome: "asc" },
    }),
    // A lista da empresa (o principal na frente), com o RT já escolhido neste orçamento mesmo que tenha saído dela
    responsaveisTecnicos(empresaId, gravado.responsavelTecnicoId),
    prisma.termoReferenciaTemplate.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, conteudo: true },
      orderBy: { nome: "asc" },
    }),
    regraIssOrcamento(empresaId),
  ]);
  // Só para os textos de ajuda (ex.: validade padrão); os valores do orçamento são os gravados
  const padroes = await padroesOrcamento(empresaId);
  // "Levar ao orçamento" (Elaborar com a IA): as linhas sugeridas da lista dos documentos entram no fim das tabelas
  const itensDosDocumentos = sp.documentos === "1" && empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA)
    ? await linhasParaOEditor(empresaId, id) : [];

  // O pedido do cliente à vista enquanto a pessoa edita: ele só aparecia na ficha, e era ler lá e lembrar aqui
  const ajuste = gravado.status === "RASCUNHO"
    ? ajusteEmAberto(gravado.status, await prisma.orcamentoEvento.findMany({ where: { orcamentoId: id, empresaId }, orderBy: { criadoEm: "desc" }, take: 60, select: { tipo: true, detalhe: true, criadoEm: true } }))
    : null;

  return (
    <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><OrcamentoForm
      mode="editar"
      clientes={clientes}
      catalogoServicos={servicos.map(({ _count, ...s }) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null, temMateriais: _count.materiais > 0 }))}
      catalogoProdutos={produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null, fatorUso: p.fatorUso == null ? null : Number(p.fatorUso) }))}
      tecnicos={tecnicos}
      termoTemplates={termoTemplates}
      inicial={inicial}
      ajuste={ajuste}
      criarVenda={criarVenda}
      aprovada={aprovada}
      reabre={reabre}
      venda={await vendaParaOFormulario(empresaId, { vendedorId: gravado.vendedorId, podeTrocar: false, codigo: inicial.codigo })}
      issAliquota={regraIss.aliquotaEmpresa}
      regraIss={regraIss}
      iaDisponivel={!!process.env.ANTHROPIC_API_KEY}
      itensDosDocumentos={itensDosDocumentos}
      padroes={padroes}
      emailAtivo={await emailConfigAtiva(empresaId)}
      limiteDesconto={await limiteAoEditar(id, session.user)}
    /></ProtegerSaida>
  );
}
