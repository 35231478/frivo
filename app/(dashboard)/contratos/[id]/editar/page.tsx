import { acrescimosParaVer } from "@/lib/contratos/acrescimos-server";
import { publicoPeloCadastro } from "@/lib/contratos/publico-server";
import type { Metadata } from "next";
import { categoriaPadraoDoContrato } from "@/lib/financeiro/plano-categorias-server";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { ContratoForm } from "@/components/forms/contrato-form";
import { catalogoServicosDoContrato } from "@/lib/contratos/itens-server";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { VendedorTravado } from "@/components/comissoes/vendedor-travado";
import { PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";
import { INCLUIR_CONTRATO, planosDoContrato } from "@/lib/contratos/ficha-server";
import { semDecimal } from "@/lib/decimal";
import { versaoDoContrato } from "@/lib/contratos/versao-server";
import { artsDoContrato, artsSugeridas } from "@/lib/arts/do-contrato";
import { APLICAR_VALOR } from "@/lib/contratos/valor-contrato";
import { parcelasDoTotal } from "@/lib/contratos/total-vigencia-server";
import { proximaParcelaPrevista } from "@/lib/contratos/valor-contrato-server";

export const metadata: Metadata = { title: "Editar contrato" };

/**
 * A EDIÇÃO do contrato é de quem tem "Contratos › editar" (a mesma do PUT). Anotações 02/12 (clique = ver,
 * botão = editar): quem só visualiza vai para a visualização (/contratos/[id]) — o antigo formulário em
 * "somente leitura" saiu (um jeito só de ver o contrato); quem não vê contratos, para /sem-permissao.
 */
export default async function EditarContratoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ aplicar?: string; publico?: string }> }) {
  const { id } = await params;
  const { aplicar: aplicarPedido, publico: ligarPublico } = (await searchParams) ?? {};
  // A escolha feita ao clicar em Editar (components/contratos/editar-contrato); sem ela, a pergunta aparece ao salvar
  const aplicar = APLICAR_VALOR.find((v) => v === aplicarPedido) ?? null;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const u = session.user;
  if (!pode(u.permissoes, "contratos", "editar", u.role)) {
    redirect(pode(u.permissoes, "contratos", "visualizar", u.role) ? `/contratos/${id}` : "/sem-permissao");
  }
  const empresaId = u.empresaId;

  const contrato = await prisma.contrato.findFirst({ where: { id, empresaId }, include: { ...INCLUIR_CONTRATO, cliente: { select: { nome: true, nomeFantasia: true, orgaoPublico: true } } } });
  if (!contrato) notFound();
  const [horarioComercial, catalogoServicos, categoriaPadrao, proximaParcela, versao, acrescimos, cobrancasDoTotal, peloCadastro, arts] = await Promise.all([
    jornadaDaEmpresa(prisma, empresaId).then(rotuloDaJornada),
    catalogoServicosDoContrato(empresaId),
    categoriaPadraoDoContrato(empresaId),
    // D2 (como no CA): a próxima parcela prevista, para a pergunta "apenas esta parcela ou todas as próximas" ao mudar o valor
    contrato.status === "ATIVO" ? proximaParcelaPrevista(prisma, contrato) : null,
    versaoDoContrato(prisma, contrato.id),
    acrescimosParaVer(empresaId, contrato),
    parcelasDoTotal(prisma, contrato),
    publicoPeloCadastro(empresaId, contrato.id, contrato.cliente),
    artsDoContrato(empresaId, [contrato]),
  ]);
  // COM-1.2: o vendedor do contrato, travado; "Trocar" só com Orçamentos › "Trocar vendedor" (a mesma permissão da venda)
  const podeTrocarVendedor = pode(u.permissoes, "orcamentos", "trocarVendedor", u.role);
  const pessoas = podeTrocarVendedor ? await prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [];
  const { vendedor, ...dados } = contrato;
  const vendedorTravado = (vendedor || podeTrocarVendedor) ? (
    <VendedorTravado url={`/api/contratos/${contrato.id}/vendedor`} vendedor={vendedor} podeTrocar={podeTrocarVendedor} opcoes={pessoas} dica="Fica no histórico do contrato." />
  ) : null;

  // Os planos de manutenção no Atendimento: os planos ligados e o atalho para criar um (só para quem vê PMOC, com o módulo)
  const planos = await planosDoContrato(u, contrato);
  const planosManutencao = planos ? <PlanosManutencaoDoContrato {...planos} /> : null;

  const daArt = arts.get(contrato.id)!, sugeridas = await artsSugeridas(empresaId, contrato, daArt);

  // Decimal não atravessa para o formulário (lib/decimal): valor mensal/total, % de reajuste e o histórico vão como número
  return <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><ContratoForm initialData={semDecimal(dados)} artAnterior={daArt.anterior} artsSugeridas={sugeridas} versao={versao} catalogoServicos={catalogoServicos} horarioComercial={horarioComercial} vendedor={vendedorTravado} planosManutencao={planosManutencao} categoriaPadrao={categoriaPadrao} proximaParcela={proximaParcela} acrescimos={acrescimos} cobrancasDoTotal={cobrancasDoTotal} publicoPeloCadastro={peloCadastro} ligarPublico={ligarPublico === "1"} aplicar={aplicar} /></ProtegerSaida>;
}
