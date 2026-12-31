import { ehAvisoDeEtiqueta } from "@/lib/equipamento/etiqueta-ilegivel";
import { ehAvisoDeQrInativo, textoQrInativo } from "@/lib/equipamento/etiqueta-inativo";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import type { Metadata } from "next";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { EquipamentoPerfil } from "@/components/equipamentos/equipamento-perfil";
import { trocasDoEquipamento } from "@/lib/equipamento/trocar-server";
import { carregarHistoricoEquipamento } from "@/lib/equipamento-historico";
import { ligacoesDoEquipamento } from "@/lib/equipamento-externa-server";
import { visaoGeralDoEquipamento } from "@/lib/equipamento/visao-geral-server";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { pediuQrAberto } from "@/lib/equipamento/qr";
import { PainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { ROTA_LISTA_EQUIPAMENTOS } from "@/lib/equipamento/painel";

export const metadata: Metadata = { title: "Equipamento" };

export default async function EquipamentoPerfilPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; qr?: string }> }) {
  const { id } = await params;
  const { aba, qr } = await searchParams;
  const session = await exigirModuloNaPagina("equipamentos");
  const empresaId = session.user.empresaId;

  // O cadastro, os formulários e a linha do tempo só dependem do id do endereço: saem juntos
  const [equipamento, respostas, linhaDoTempo] = await Promise.all([prisma.equipamento.findFirst({
    where: { id, empresaId },
    include: {
      tipoEquipamento: { select: { id: true, nome: true, chaveEnum: true } },
      unidade: { include: { cliente: { select: { id: true, nome: true, nomeFantasia: true } } } },
      qrcode: { select: { id: true, codigo: true, ativo: true } },
    },
  }),
  // Histórico de formulários respondidos (por equipamento), agrupado por preenchimento (atividade + formulário)
  prisma.respostaFormularioEquipamento.findMany({
    where: { equipamentoId: id, empresaId },
    orderBy: { respondidoEm: "desc" },
    select: {
      atividadeId: true,
      formularioId: true,
      resposta: true,
      arquivoUrl: true,
      respondidoEm: true,
      campo: { select: { id: true, label: true, tipo: true, ordem: true } },
      formulario: { select: { nome: true } },
      respondidoPor: { select: { nome: true } },
      atividade: {
        select: {
          id: true, titulo: true,
          tipoOs: { select: { nome: true, cor: true } },
          ordemServico: { select: { id: true, numero: true } },
        },
      },
    },
  }),
  // Linha do tempo de atendimentos (OS diretas + atividades com vários equipamentos)
  carregarHistoricoEquipamento(empresaId, id, filtroOrdens(session.user)), // COM-1: escopo
  ]);
  if (!equipamento) notFound();

  // Agrupa por (atividade + formulário)
  const mapa = new Map<string, any>();
  for (const r of respostas) {
    const chave = `${r.atividadeId}|${r.formularioId}`;
    if (!mapa.has(chave)) {
      mapa.set(chave, {
        chave,
        formularioNome: r.formulario.nome,
        osId: r.atividade.ordemServico.id,
        osNumero: r.atividade.ordemServico.numero,
        atividadeTitulo: r.atividade.titulo,
        tipoOs: r.atividade.tipoOs,
        respondidoEm: r.respondidoEm,
        respondidoPor: r.respondidoPor?.nome ?? null,
        campos: [] as any[],
      });
    }
    const g = mapa.get(chave);
    g.campos.push({ label: r.campo.label, tipo: r.campo.tipo, ordem: r.campo.ordem, resposta: r.resposta, arquivoUrl: r.arquivoUrl });
    if (r.respondidoEm > g.respondidoEm) g.respondidoEm = r.respondidoEm;
  }
  const historico = [...mapa.values()].map((g) => ({
    ...g,
    campos: g.campos.sort((a: any, b: any) => a.ordem - b.ordem),
  }));

  const tipoNome = equipamento.tipoEquipamento?.nome
    ?? LABELS_TIPO_EQUIPAMENTO[equipamento.tipo as keyof typeof LABELS_TIPO_EQUIPAMENTO]
    ?? equipamento.tipo;

  // Visão rápida — derivada dos atendimentos; a "próxima" é a atividade agendada mais próxima (a do plano de
  // manutenção inclusive: o PMOC gera as OS do cronograma). A previsão pela recorrência do contrato saiu (anotação do
  // dono, 30/11): o contrato não gera mais OS, a data prevista não viraria OS.
  const agora = Date.now();
  const concluidos = linhaDoTempo.filter((ev) => ev.status === "CONCLUIDA");
  const agendada = linhaDoTempo
    .filter((ev) => ev.status === "AGENDADA" && new Date(ev.data).getTime() >= agora)
    .sort((a, b) => a.data.localeCompare(b.data))[0];
  const indicadores = {
    ultimoAtendimento: concluidos[0]?.data ?? null,
    proxima: agendada
      ? { data: agendada.data, origem: agendada.tipoServico?.nome ?? agendada.titulo, osId: agendada.os.id }
      : null,
    totalAtendimentos: concluidos.length,
  };

  // T3 (17): a condensadora a que ele está ligado e, se ele é a condensadora, as internas ligadas a ele
  const ligacoes = await ligacoesDoEquipamento(empresaId, id, equipamento.ligadaAId);
  // A32: a Visão geral, com os mesmos dados da ficha do app (os valores só com Financeiro › Visualizar)
  const visaoGeral = await visaoGeralDoEquipamento(empresaId, id, { permissoes: session.user.permissoes, role: session.user.role });
  // A24/A30: os dados deste cadastro alterados em campo, ainda a conferir (o aviso leva a Conferir cadastro)
  const aConferir = await prisma.equipamentoAlteracaoCampo.findMany({ where: { empresaId, equipamentoId: id, situacao: "PENDENTE" }, select: { origem: true, valorDepois: true } });
  const alteracoesPendentes = aConferir.length;
  // Trocar por outro: as duas fichas apontam uma para a outra
  const trocas = await trocasDoEquipamento(empresaId, id);
  // GER-05: "Garantia vencendo" nos dias de aviso da empresa
  const prazos = await prazosAvisoDaEmpresa(empresaId);

  // Como no Field: a ficha abre num painel por cima da lista (pela lista, a rota interceptada; por um link, a lista vem
  // por baixo). O X e o Esc voltam à lista.
  const tituloPainel = nomeOuFabricante(equipamento);
  return (
    <PainelSobreLista titulo={tituloPainel} rotaLista={ROTA_LISTA_EQUIPAMENTOS}>
    <EquipamentoPerfil
      avisoGarantiaDias={prazos.garantiaEquipamento}
      visaoGeral={visaoGeral}
      ligacoes={ligacoes}
      trocas={trocas}
      alteracoesPendentes={alteracoesPendentes}
      avisoQrInativo={alteracoesPendentes > 0 && aConferir.every(ehAvisoDeQrInativo) ? textoQrInativo(aConferir[0].valorDepois) : null}
      soEtiquetaIlegivel={alteracoesPendentes > 0 && aConferir.every(ehAvisoDeEtiqueta)}
      indicadores={indicadores}
      equipamento={equipamento as any}
      tipoNome={tipoNome}
      historico={historico}
      linhaDoTempo={linhaDoTempo}
      abaInicial={aba}
      qrAberto={pediuQrAberto(qr)}
    />
    </PainelSobreLista>
  );
}
