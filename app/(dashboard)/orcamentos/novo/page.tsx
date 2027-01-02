import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { dadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { conversaParaOrcamento } from "@/lib/whatsapp/os-server";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { MAX_OCORRENCIAS_ORCAMENTO } from "@/lib/ocorrencias/orcamento-server";
import { ErroOcorrencias } from "@/lib/ocorrencias/servidor";
import { preenchimentoDoRetorno } from "@/lib/retornos/pendencia-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { orcamentoParaOFormulario } from "@/lib/orcamentos/inicial-server";
import { copiaDoOrcamento } from "@/lib/orcamentos/copia";
import { tituloDoFormulario } from "@/lib/orcamentos/venda";
import { vendaParaOFormulario } from "@/lib/orcamentos/venda-server";
import { limiteDeDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { chaveHojeBR } from "@/lib/fuso";
import { NovaVendaOuContrato } from "@/components/contratos/nova-venda-contrato";
import { dadosDoNovoContrato } from "@/lib/contratos/novo-server";

/** ?venda=avulsa|recorrente abre como venda: o título da aba também (lib/orcamentos/venda) */
const tipoPedido = (venda?: string) => (venda === "avulsa" ? "AVULSA" as const : venda === "recorrente" ? "RECORRENTE" as const : undefined);
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ venda?: string }> }): Promise<Metadata> {
  return { title: tituloDoFormulario("novo", tipoPedido((await searchParams).venda) ?? "ORCAMENTO") };
}

export default async function NovoOrcamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string; osId?: string; origemOsId?: string; conversa?: string; ocorrencias?: string; retornoId?: string; copiarDe?: string; modelo?: string; venda?: string; item?: string }>;
}) {
  const { clienteId: clientePedido, osId, origemOsId, conversa, ocorrencias: idsOcorrencias, retornoId, copiarDe, modelo, venda, item } = await searchParams;
  // "Vender" na lista de clientes (como a Nova venda do Conta Azul): ?venda=avulsa abre com Venda avulsa marcada
  const vendaInicial = tipoPedido(venda);
  // Nova venda de produto / de serviço (o menu da lista)
  const itemInicial = item === "produto" ? "PRODUTO" as const : "SERVICO" as const;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // Sem permissão de criar: volta para a lista (o botão "Novo orçamento" já fica oculto; a API também recusa)
  if (!pode(session.user.permissoes, "orcamentos", "criar", session.user.role)) redirect("/orcamentos");
  const empresaId = session.user.empresaId;
  const limiteDesconto = await limiteDeDesconto(session.user.id, session.user.role);
  const dadosVenda = await vendaParaOFormulario(empresaId, { vendedorId: session.user.id ?? null, podeTrocar: pode(session.user.permissoes, "orcamentos", "trocarVendedor", session.user.role) });
  // Frente F, item 1: "Clonar orçamento" (Mais ações do orçamento) → o construtor abre com a cópia, editável; o cliente e o
  // local podem mudar antes de criar. O original é da empresa e do escopo da pessoa ("Ver só os próprios"); fora disso,
  // abre um orçamento novo em branco
  if (copiarDe) {
    const original = (await noEscopo(session.user, "orcamento", copiarDe))
      ? await orcamentoParaOFormulario(empresaId, copiarDe, { verCusto: podeVerCusto(session.user) })
      : null;
    if (original) {
      const dados = await dadosNovoOrcamento(empresaId, {});
      const copia = copiaDoOrcamento(original.inicial, {
        cobrancaMateriais: dados.padroes.cobrancaMateriais,
        responsaveisTecnicos: dados.tecnicos.map((t) => t.id),
        responsavelPadrao: dados.padroes.responsavelTecnicoId,
        hoje: chaveHojeBR(),
      });
      return (
        <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}>
          <OrcamentoForm mode="novo" venda={dadosVenda} limiteDesconto={limiteDesconto} {...dados} inicial={copia} copiaDe={{ id: original.inicial.id, codigo: original.inicial.codigo }} />
        </ProtegerSaida>
      );
    }
  }
  // Atendimento WhatsApp (PR 4): "Criar orçamento" na conversa → o cliente é o dela, e o orçamento fica ligado ao salvar
  const conversaWhatsapp = conversa ? await conversaParaOrcamento(session.user, empresaId, conversa) : null;
  // Retorno programado: "Cliente confirmou" em Pendências → o cliente, o local e a descrição vêm do retorno; ao criar, ele
  // fica Confirmado. Sem Retorno › gerenciar ou com o módulo desligado, abre como um orçamento novo qualquer
  const podeRetorno = !!retornoId && !conversaWhatsapp && pode(session.user.permissoes, "retornos", "gerenciar", session.user.role)
    && empresaTemModulo(await modulosDesligados(empresaId), "retornos");
  const doRetorno = podeRetorno ? await preenchimentoDoRetorno(empresaId, retornoId!) : null;
  const retorno = doRetorno?.ok ? doRetorno.dados : null;
  const clienteId = conversaWhatsapp?.clienteId ?? retorno?.clienteId ?? clientePedido;
  // A34: "Gerar orçamento" do painel Ocorrências → o local, a descrição e os itens sugeridos vêm das escolhidas
  const ids = [...new Set((idsOcorrencias ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX_OCORRENCIAS_ORCAMENTO);
  const ocorrencias = ids.length ? { ids, tipos: tiposQuePodeTratar(session.user.permissoes as Permissoes, session.user.role) } : null;

  // COM-1: a OS de fora do "Ver só os próprios" não preenche o orçamento (abre como um novo qualquer)
  const osVisivel = osId && (await noEscopo(session.user, "ordem", osId)) ? osId : undefined;
  // A vistoria ("Fazer orçamento" da lista): o orçamento nasce dela, com as medidas, as fotos e os itens
  const origemVisivel = origemOsId && (await noEscopo(session.user, "ordem", origemOsId)) ? origemOsId : undefined;

  let dados: Awaited<ReturnType<typeof dadosNovoOrcamento>>;
  try {
    dados = await dadosNovoOrcamento(empresaId, { clienteId, osId: osVisivel, origemOsId: origemVisivel, ocorrencias });
  } catch (e) {
    if (e instanceof ErroOcorrencias) redirect(`/ocorrencias?aviso=${encodeURIComponent(e.message)}`);
    throw e;
  }
  if (retorno) {
    // O local do retorno manda no "Para:"; a descrição é a da manutenção programada (pode editar)
    const destinatarioInicial = dados.destinatarioInicial && retorno.unidadeId ? { ...dados.destinatarioInicial, unidadeId: retorno.unidadeId } : dados.destinatarioInicial;
    return (
      <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}>
        <OrcamentoForm mode="novo" venda={dadosVenda} limiteDesconto={limiteDesconto} vendaInicial={vendaInicial} itemInicial={itemInicial} {...dados} destinatarioInicial={destinatarioInicial} descricaoInicial={retorno.descricao} retornoProgramado={{ id: retorno.id, rotulo: retorno.rotulo }} />
      </ProtegerSaida>
    );
  }
  // Venda recorrente = o contrato, no mesmo formulário (components/contratos/nova-venda-contrato). Fora da conversa, da OS e
  // das ocorrências: nelas o que nasce fica ligado ao orçamento
  const soVenda = !conversaWhatsapp && !osVisivel && !origemVisivel && !ocorrencias && pode(session.user.permissoes, "contratos", "criar", session.user.role)
    && empresaTemModulo(await modulosDesligados(empresaId), "contratos");
  const contrato = soVenda ? await dadosDoNovoContrato(session.user) : null;
  return <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><NovaVendaOuContrato mode="novo" modeloInicial={modelo} venda={dadosVenda} limiteDesconto={limiteDesconto} vendaInicial={vendaInicial} itemInicial={itemInicial} conversaWhatsapp={conversaWhatsapp} contrato={contrato} {...dados} /></ProtegerSaida>;
}
