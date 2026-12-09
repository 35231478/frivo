import type { Metadata } from "next";
import Link from "next/link";
import { partesSemRepetir } from "@/lib/publico/local";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, getPortalBranding, STATUS_CONTA_PORTAL, escopoDasOs } from "@/lib/portal-server";
import { formatarData, nomeMes } from "@/lib/utils";
import { CalendarDays, Headset } from "lucide-react";
import { acessoPedidoNoPortal, pendentesDoCliente } from "@/lib/pedido-cliente/portal-server";
import { chaveDiaBR, chaveDiaCivil, diaCivilPassou, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { pendenciasDoCliente } from "@/lib/os/aceite-server";
import { caminhoPublicoAceite } from "@/lib/os/aceite";
import { podeResponder } from "@/lib/orcamentos/ciclo";
import { planosDoPortal, LABEL_SITUACAO_PORTAL } from "@/lib/pmoc-portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { emAndamento, itensAguardando, quandoOTecnicoVem } from "@/lib/portal/inicio";
import { semTravessao } from "@/lib/tecnico/linha-os";
import { osDoPortal, SELECT_OS_PORTAL, tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { AguardandoVoce } from "@/components/portal/aguardando-voce";
import { LinhaOsPortal } from "@/components/portal/linha-os-portal";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { ResumoPmoc, Situacao } from "@/components/portal/equipamentos-portal";
import { resumoDoPmoc } from "@/lib/portal/conformidade";
import { hojeISO } from "@/lib/pmoc";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { equipamentosQuePrecisamDeAtencao } from "@/lib/ocorrencias/portal-server";
import { AtencaoPortal } from "@/components/portal/atencao-portal";

export const metadata: Metadata = { title: "Portal — Início" };
export const dynamic = "force-dynamic";

const ABERTOS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;
const LIMITE_LISTA = 5;
/** Chamados e visitas juntos: um pouco mais que cada lista tinha antes; o resto, em Chamados e na Agenda */
const LIMITE_LISTA_ANDAMENTO = 8;

/**
 * O INÍCIO do portal (painel, direção A, #607), de cima para baixo:
 *  1. "Precisa de você": orçamento para aprovar, fatura, serviço concluído para confirmar, pedido de compra;
 *  2. "Em andamento": os chamados abertos e as visitas programadas dos próximos dias numa lista só, na ordem de
 *     quando o técnico vem, com a resposta em palavras (o resto da programação fica na Agenda: PC-18);
 *  3. documentos e PMOC, e os equipamentos que pedem atenção.
 * Bloco vazio não aparece. Cada bloco só aparece com a permissão do contato (e o módulo ligado).
 */
export default async function PortalDashboard() {
  const { user } = await requirePortalSession();
  const { clienteId, empresaId } = user;
  // Loja de Módulos: a permissão que depende de um módulo desligado (Financeiro, Equipamentos) vale false aqui
  const modulos = await modulosDoPortal(empresaId);
  const permissoes = permissoesComModulos(user.permissoes, modulos);
  const branding = await getPortalBranding(empresaId);
  // Vencimento e vigência são dias civis: "hoje" pelo calendário de Brasília
  const hoje = hojeDiaCivil();
  const em30dias = hojeDiaCivil(new Date(), 30);
  // OS só para quem tem verOS (ou abrirChamados, que acompanha o que abre); as visitas programadas, só com verOS
  const verChamados = !!(permissoes.verOS || permissoes.abrirChamados);

  const [abertas, tiposDeVisita, medicoesPend, boletos, contratosVencendo, orcamentos, relatorios, planos, equipamentos, precisamAtencao] = await Promise.all([
    verChamados ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, status: { in: [...ABERTOS] }, ...escopoDasOs({ id: user.id, permissoes }) }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" }, take: 500,
    }) : Promise.resolve([]),
    verChamados ? tiposDeVisitaProgramada(empresaId) : Promise.resolve(new Set<string>()),
    permissoes.verFinanceiro ? prisma.medicao.findMany({ where: { empresaId, clienteId, status: "AGUARDANDO_APROVACAO" }, select: { id: true, mes: true, ano: true, valorLiquido: true } }) : Promise.resolve([]),
    permissoes.verBoletos ? prisma.contaReceber.findMany({
      where: { empresaId, clienteId, status: { in: [...STATUS_CONTA_PORTAL] } },
      select: { id: true, dataVencimento: true, status: true, valor: true, valorRecebido: true }, orderBy: { dataVencimento: "asc" },
    }) : Promise.resolve([]),
    modulos.contratos ? prisma.contrato.findMany({ where: { empresaId, clienteId, status: "ATIVO", dataFim: { gte: hoje, lte: em30dias } }, select: { numero: true, dataFim: true } }) : Promise.resolve([]),
    // O orçamento enviado ao cliente: quem vê valores, ou o contato a quem ele foi endereçado
    modulos.orcamentos ? prisma.orcamento.findMany({
      where: { empresaId, clienteId, status: "ENVIADO", ...(permissoes.verValores ? {} : { contatoClienteId: user.id }) },
      select: { id: true, codigo: true, nome: true, tipo: true, status: true, totalGeral: true, validadeEm: true, tokenPublico: true },
      orderBy: { criadoEm: "asc" }, take: 20,
    }) : Promise.resolve([]),
    permissoes.verDocumentos ? prisma.relatorioOs.findMany({
      where: { empresaId, ordemServico: { clienteId }, escopo: { in: ["GERAL", "MEDICAO_COMPLETA"] } },
      select: { id: true, numero: true, tipo: true, mesReferencia: true, anoReferencia: true, tokenPublico: true, criadoEm: true }, orderBy: { criadoEm: "desc" }, take: 3,
    }) : Promise.resolve([]),
    permissoes.verDocumentos && modulos.pmoc ? planosDoPortal(empresaId, clienteId, { verOS: false }) : Promise.resolve([]),
    permissoes.verEquipamentos ? equipamentosDoPortal({ empresaId, clienteId }) : Promise.resolve(null),
    // A34: os parados e em atenção ainda abertos (Configurações › Ocorrências › Portal do cliente)
    permissoes.verEquipamentos ? equipamentosQuePrecisamDeAtencao({ empresaId, clienteId }) : Promise.resolve([]),
  ]);

  // Serviços concluídos à espera da confirmação do cliente (quem vê as OS ou abre chamados)
  const pendencias = verChamados ? await pendenciasDoCliente(empresaId, clienteId) : [];
  // PC-2: o comprador vê quantos serviços aguardam o pedido de compra (os que ele ainda não enviou)
  const pedido = await acessoPedidoNoPortal(user);
  const semPedido = pedido.pode ? (await pendentesDoCliente(empresaId, clienteId)).filter((i) => !i.emConferencia && (modulos.orcamentos || i.tipo !== "orcamento")).length : 0;

  // ── 1. Precisa de você ──
  const aguardando = itensAguardando({
    verValores: !!permissoes.verValores,
    orcamentos: orcamentos.filter((o) => podeResponder(o)).map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, proposta: o.tipo === "PROPOSTA_CONTRATO", total: Number(o.totalGeral),
      validade: o.validadeEm ? chaveDiaCivil(o.validadeEm) : null, href: `/orcamento/${o.tokenPublico}`,
    })),
    faturasAprovar: medicoesPend.map((m) => ({ id: m.id, mes: m.mes, ano: m.ano, valor: Number(m.valorLiquido) })),
    podeAprovarFaturas: !!permissoes.aprovarMedicoes,
    faturasAbertas: boletos.map((b) => ({ vencimento: b.dataVencimento ? chaveDiaCivil(b.dataVencimento) : null, vencida: diaCivilPassou(b.dataVencimento), saldo: Number(saldoDaConta(b)) })),
    confirmar: pendencias.map((p) => ({
      osId: p.osId, numero: p.numero, servico: p.servico, concluidaEm: p.concluidaEm ? chaveDiaBR(new Date(p.concluidaEm)) : null, href: caminhoPublicoAceite(p.token),
    })),
    pedidosSemCompra: semPedido,
    contratosVencendo: contratosVencendo.map((c) => ({ numero: c.numero, fim: chaveDiaCivil(c.dataFim!), dias: Math.max(0, diasAteDiaCivil(c.dataFim) ?? 0) })),
  });

  // ── 2. Em andamento: chamados e visitas dos próximos dias, na ordem de quando o técnico vem ──
  const agora = new Date();
  const hojeChave = chaveDiaBR(agora);
  const andamento = emAndamento(abertas.map((o) => osDoPortal(o, tiposDeVisita, agora)), hojeChave, !!permissoes.verOS);

  // Rodada 3 (PR 3): a conformidade do PMOC ("PMOC em dia 8 de 16", a próxima preventiva) e o que pede atenção
  const atencao = equipamentos ? equipamentos.filter((e) => e.situacao === "A_AGENDAR" || e.situacao === "REAGENDADA" || e.situacao === "OCORRENCIA") : [];
  const comPmoc = equipamentos ? resumoDoPmoc(equipamentos).total > 0 : false;
  const blocoEquipamentos = comPmoc || atencao.length > 0;
  const hojeBR = hojeISO();
  const verTodos = (href: string, rotulo: string) => <Link href={href} className="text-acento hover:underline font-medium">{rotulo}</Link>;
  const temDocumentos = planos.length > 0 || relatorios.length > 0;
  const nada = !aguardando.length && !andamento.length && !temDocumentos && !blocoEquipamentos && !precisamAtencao.length;

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Início"
        // PC-25: o nome do cliente já está no topo; aqui só a frase de boas-vindas que a empresa escreveu
        descricao={branding.boasVindas || undefined}
        acoes={permissoes.abrirChamados ? <Link href="/portal/chamados/novo" className="btn-primary hidden sm:inline-flex" data-abrir-chamado-inicio><Headset className="w-4 h-4" aria-hidden /> Abrir chamado</Link> : undefined}
      />
      {/* No celular, a ação principal ocupa a largura toda, logo abaixo do título (direção A, #607) */}
      {permissoes.abrirChamados && (
        <Link href="/portal/chamados/novo" className="btn-primary w-full justify-center min-h-[48px] sm:hidden" data-abrir-chamado-inicio-celular>
          <Headset className="w-4 h-4" aria-hidden /> Abrir chamado
        </Link>
      )}

      <AguardandoVoce itens={aguardando} />

      <AtencaoPortal itens={precisamAtencao} limite={LIMITE_LISTA} />

      {nada && (
        <div className="bg-white rounded-card border border-surface-border shadow-card">
          <PortalVazio icone={CalendarDays} titulo="Nenhuma pendência" />
        </div>
      )}

      {andamento.length > 0 && (
        <PortalSecao titulo="Em andamento" apoio={andamento.length}
          corpo="lista" acao={verTodos("/portal/chamados", "Chamados")} data-inicio-andamento={andamento.length}>
          {andamento.slice(0, LIMITE_LISTA_ANDAMENTO).map((o) => <LinhaOsPortal key={o.id} os={o} quando={quandoOTecnicoVem(o, hojeChave)} />)}
        </PortalSecao>
      )}

      {(temDocumentos || blocoEquipamentos) && (
        <div className="grid gap-6 lg:grid-cols-2 items-start">
          {temDocumentos && (
            <PortalSecao titulo="Documentos e PMOC" corpo="lista" acao={verTodos("/portal/documentos", "Documentos")} data-inicio-documentos>
              {planos.slice(0, 2).map((p) => (
                <PortalLinha key={p.id} href="/portal/documentos" principal={semTravessao(p.nome)}
                  apoio={<span className="flex flex-wrap gap-x-3"><span>{p.unidadeNome}</span><span>Validade {formatarData(p.dataExpiracao)}</span></span>}
                  direita={<PontoEstado tom={p.situacao === "VIGENTE" ? "concluida" : "a-fazer"} rotulo={LABEL_SITUACAO_PORTAL[p.situacao]} className="text-xs" />} />
              ))}
              {relatorios.map((r) => (
                <PortalLinha key={r.id} href={`/relatorio/os/${r.tokenPublico}`} externo
                  principal={r.tipo === "MEDICAO" ? `Fatura de ${nomeMes(r.mesReferencia)}/${r.anoReferencia}` : `Relatório ${r.numero}`}
                  direita={<span className="text-xs text-ink-muted tabular-nums">{formatarData(r.criadoEm)}</span>} />
              ))}
            </PortalSecao>
          )}
          {equipamentos && blocoEquipamentos && (
            <PortalSecao titulo="Equipamentos" apoio={equipamentos.length} corpo="lista" acao={verTodos("/portal/equipamentos", "Equipamentos")} data-inicio-equipamentos>
              {comPmoc && <div className="px-5 py-3.5"><ResumoPmoc equipamentos={equipamentos} /></div>}
              {atencao.slice(0, 4).map((e) => (
                <PortalLinha key={e.id} href={`/portal/equipamentos/${e.id}`} principal={e.nome}
                  apoio={<>
                    <span className="flex flex-wrap gap-x-3">{partesSemRepetir([e.local, e.setor]).map((t) => <span key={t}>{t}</span>)}</span>
                    {/* a situação embaixo do nome (no celular, à direita ela espremia o nome) */}
                    <span className="mt-1.5 block"><Situacao e={e} hoje={hojeBR} tamanho="sm" /></span>
                  </>} />
              ))}
            </PortalSecao>
          )}
        </div>
      )}
    </div>
  );
}
