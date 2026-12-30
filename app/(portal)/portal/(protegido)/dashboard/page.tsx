import type { Metadata } from "next";
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import Link from "next/link";
import { partesSemRepetir } from "@/lib/publico/local";
import { aPagarDaFatura } from "@/lib/financeiro/retencoes";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, getPortalBranding, STATUS_CONTA_PORTAL, escopoDasOs, locaisDoPortal } from "@/lib/portal-server";
import { escopoDoContrato, locaisDoContato } from "@/lib/portal/escopo-local";
import { CalendarDays, Headset } from "lucide-react";
import { acessoPedidoNoPortal, pendentesDoCliente } from "@/lib/pedido-cliente/portal-server";
import { chaveDiaBR, chaveDiaCivil, chaveHojeBR, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, passouDoPrazo } from "@/lib/financeiro/dia-util-cobranca";
import { pendenciasDoCliente } from "@/lib/os/aceite-server";
import { caminhoPublicoAceite } from "@/lib/os/aceite";
import { podeResponder } from "@/lib/orcamentos/ciclo";
import { orcamentosQueOContatoAprova } from "@/lib/portal/orcamento-local-server";
import { laudosSemPlanoDoPortal, planosDoPortal } from "@/lib/pmoc-portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { emAndamento, itensAguardando, laudosAVencer, pmocNumaLinha, quandoOTecnicoVem } from "@/lib/portal/inicio";
import { osDoPortal, SELECT_OS_PORTAL, tiposDeVisitaProgramada, ultimaVisitaDoCliente } from "@/lib/portal/inicio-server";
import { diaBR, PortalLinha, PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { AguardandoVoce } from "@/components/portal/aguardando-voce";
import { LinhaOsPortal } from "@/components/portal/linha-os-portal";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { AtualizarSozinha } from "@/components/portal/atualizar-sozinha";
import { Situacao } from "@/components/portal/equipamentos-portal";
import { hojeISO } from "@/lib/pmoc";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { equipamentosQuePrecisamDeAtencao } from "@/lib/ocorrencias/portal-server";
import { AtencaoPortal } from "@/components/portal/atencao-portal";
import { FiltroLocalPortal } from "@/components/portal/filtro-local-portal";
import { linkDoOrcamentoNoPortal, linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { oQueApareceNoInicio } from "@/lib/portal/inicio-vazio";

export const metadata: Metadata = { title: "Portal · Início" };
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
 *  3. lado a lado, "Última visita" (com o relatório) e o PMOC numa linha; abaixo, os equipamentos que pedem atenção.
 * Bloco vazio não aparece. Cada bloco só aparece com a permissão do contato (e o módulo ligado).
 * Com dois locais ou mais, o filtro "Todos os locais" (o mesmo de Documentos e Agenda) vale para o que é de um local:
 * Em andamento, Última visita, PMOC e equipamentos. "Precisa de você" mostra sempre tudo: o que pede a pessoa não
 * fica escondido atrás de um filtro (e fatura e contrato não são de um local só).
 */
export default async function PortalDashboard(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePortalSession();
  const { clienteId, empresaId } = user;
  // O filtro de local: só um local ativo do próprio cliente vale; outro valor na URL é ignorado (PC-19)
  // Acessos por local (#607): o Usuário de local só tem os locais dele no filtro (e em tudo abaixo)
  const locais = await locaisDoPortal(user, { soAtivos: true });
  const pedidoLocal = (await props?.searchParams)?.local;
  const local = typeof pedidoLocal === "string" && locais.some((l) => l.id === pedidoLocal) ? pedidoLocal : undefined;
  // Loja de Módulos: a permissão que depende de um módulo desligado (Financeiro, Equipamentos) vale false aqui
  const modulos = await modulosDoPortal(empresaId);
  const permissoes = permissoesComModulos(user.permissoes, modulos);
  const branding = await getPortalBranding(empresaId);
  // Vencimento e vigência são dias civis: "hoje" pelo calendário de Brasília
  const hoje = hojeDiaCivil();
  const em30dias = hojeDiaCivil(new Date(), 30);
  // OS só para quem tem verOS (ou abrirChamados, que acompanha o que abre); as visitas programadas, só com verOS
  const verChamados = !!(permissoes.verOS || permissoes.abrirChamados);

  const escopo = escopoDasOs({ ...user, permissoes });
  // Acessos por local (#607, item f): o Usuário de local só vê orçamento para aprovar com "Aprovar orçamento do local"
  const filtroOrcamentos = modulos.orcamentos ? await orcamentosQueOContatoAprova(user, !!permissoes.verValores) : null;
  const [abertas, tiposDeVisita, medicoesPend, boletos, contratosVencendo, orcamentos, ultima, todosOsPlanos, locaisComLaudo, todosOsEquipamentos, precisamAtencao] = await Promise.all([
    verChamados ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, unidadeId: local, status: { in: [...ABERTOS] }, ...escopo }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" },
    }) : Promise.resolve([]),
    verChamados ? tiposDeVisitaProgramada(empresaId) : Promise.resolve(new Set<string>()),
    permissoes.verFinanceiro ? prisma.medicao.findMany({ where: { empresaId, clienteId, status: "AGUARDANDO_APROVACAO" }, select: { id: true, mes: true, ano: true, valorLiquido: true, valorRetencoes: true } }) : Promise.resolve([]),
    // Caçada do portal P-4: o cartão leva às Faturas, que pedem "Ver financeiro"; só "Ver boletos" dava um link para "Sem acesso"
    permissoes.verFinanceiro && permissoes.verBoletos ? prisma.contaReceber.findMany({
      where: { empresaId, clienteId, status: { in: [...STATUS_CONTA_PORTAL] } },
      select: { id: true, dataVencimento: true, status: true, valor: true, valorRecebido: true, formaPagamento: true, boletoStatus: true }, orderBy: { dataVencimento: "asc" },
    }) : Promise.resolve([]),
    permissoes.verDocumentos && modulos.contratos ? prisma.contrato.findMany({ where: { empresaId, clienteId, status: "ATIVO", dataFim: { gte: hoje, lte: em30dias }, ...escopoDoContrato(user) }, select: { numero: true, dataFim: true } }) : Promise.resolve([]),
    // O orçamento enviado ao cliente: quem vê valores, ou o contato a quem ele foi endereçado (lib/portal/orcamento-local-server)
    filtroOrcamentos ? prisma.orcamento.findMany({
      where: filtroOrcamentos,
      select: { id: true, codigo: true, nome: true, tipo: true, status: true, totalGeral: true, valorMensal: true, validadeEm: true, tokenPublico: true, unidade: { select: { nome: true } } },
      orderBy: { criadoEm: "asc" },
    }) : Promise.resolve([]),
    // Painel (#607): a última OS concluída, com o técnico e o relatório (o mesmo escopo das OS acima)
    verChamados ? ultimaVisitaDoCliente({ empresaId, clienteId, unidadeId: local, escopo }) : Promise.resolve(null),
    permissoes.verDocumentos && modulos.pmoc ? planosDoPortal(empresaId, clienteId, { verOS: false, locais: locaisDoContato(user) }) : Promise.resolve([]),
    // O laudo do ar vencido aparece no Início também quando o local não tem plano no portal
    permissoes.verDocumentos && modulos.pmoc ? laudosSemPlanoDoPortal(empresaId, clienteId, [], locaisDoContato(user)) : Promise.resolve([]),
    permissoes.verEquipamentos ? equipamentosDoPortal(user) : Promise.resolve(null),
    // A34: os parados e em atenção ainda abertos (Configurações › Ocorrências › Portal do cliente)
    permissoes.verEquipamentos ? equipamentosQuePrecisamDeAtencao({ ...user, unidadeId: local }) : Promise.resolve([]),
  ]);

  // Serviços concluídos à espera da confirmação do cliente (quem vê as OS ou abre chamados)
  // PC-03: o mesmo escopo das OS (quem só abre chamados confirma só o que abriu)
  const pendencias = verChamados ? await pendenciasDoCliente(empresaId, clienteId, escopo) : [];
  // PC-2: o comprador vê quantos serviços aguardam o pedido de compra (os que ele ainda não enviou)
  const pedido = await acessoPedidoNoPortal(user);
  const semPedido = pedido.pode ? (await pendentesDoCliente(empresaId, clienteId)).filter((i) => !i.emConferencia && (modulos.orcamentos || i.tipo !== "orcamento")).length : 0;

  // ── 1. Precisa de você ──
  const feriados = await feriadosDaEmpresa(prisma, empresaId);
  const laudos = laudosAVencer(locaisComLaudo);
  const aguardando = itensAguardando({
    verValores: !!permissoes.verValores,
    verValoresOrcamentos: !!permissoes.verValores || user.papel === "LOCAL",
    laudos,
    orcamentos: orcamentos.filter((o) => podeResponder(o)).map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, proposta: o.tipo === "PROPOSTA_CONTRATO", total: valorDaNegociacao(o),
      validade: o.validadeEm ? chaveDiaCivil(o.validadeEm) : null, href: linkDoOrcamentoNoPortal(o.tokenPublico), local: locais.length > 1 ? o.unidade?.nome : null,
    })),
    faturasAprovar: medicoesPend.map((m) => ({ id: m.id, mes: m.mes, ano: m.ano, valor: Number(m.valorLiquido), pagar: aPagarDaFatura(m) })),
    podeAprovarFaturas: !!permissoes.aprovarMedicoes,
    faturasAbertas: boletos.map((b) => ({ vencimento: b.dataVencimento ? chaveDiaCivil(b.dataVencimento) : null, vencida: !!b.dataVencimento && passouDoPrazo(chaveDiaCivil(b.dataVencimento), chaveHojeBR(), cobradaPorBoleto(b), feriados), saldo: Number(saldoDaConta(b)) })),
    confirmar: pendencias.map((p) => ({
      osId: p.osId, numero: p.numero, servico: p.servico, concluidaEm: p.concluidaEm ? chaveDiaBR(new Date(p.concluidaEm)) : null, href: caminhoPublicoAceite(p.token), local: locais.length > 1 ? p.local : null,
    })),
    pedidosSemCompra: semPedido,
    contratosVencendo: contratosVencendo.map((c) => ({ numero: c.numero, fim: chaveDiaCivil(c.dataFim!), dias: Math.max(0, diasAteDiaCivil(c.dataFim) ?? 0) })),
  });

  // ── 2. Em andamento: chamados e visitas dos próximos dias, na ordem de quando o técnico vem ──
  const agora = new Date();
  const hojeChave = chaveDiaBR(agora);
  const andamento = emAndamento(abertas.map((o) => osDoPortal(o, tiposDeVisita, agora)), hojeChave, !!permissoes.verOS);

  // ── 3. PMOC numa linha (os planos e os equipamentos do local escolhido) e os equipamentos que pedem atenção ──
  const planos = local ? todosOsPlanos.filter((p) => p.locais.some((l) => l.unidadeId === local)) : todosOsPlanos;
  const equipamentos = todosOsEquipamentos && local ? todosOsEquipamentos.filter((e) => e.localId === local) : todosOsEquipamentos;
  const pmoc = modulos.pmoc ? pmocNumaLinha({ planos, equipamentos, laudosVencidos: laudos.filter((l) => l.vencido && (!local || l.unidadeId === local)).length }) : null;
  const destinoPmoc = pmoc?.destino === "equipamentos" && permissoes.verEquipamentos ? "/portal/equipamentos" : permissoes.verDocumentos ? "/portal/documentos" : "/portal/equipamentos";
  const atencao = equipamentos ? equipamentos.filter((e) => e.situacao === "A_AGENDAR" || e.situacao === "REAGENDADA" || e.situacao === "OCORRENCIA")
    // O que já está em "Equipamentos que precisam de atenção", logo acima, não aparece de novo
    .filter((e) => !precisamAtencao.some((o) => o.equipamentoId === e.id)) : [];
  const hojeBR = hojeISO();
  const verTodos = (href: string, rotulo: string) => <Link href={href} className="text-acento hover:underline font-medium">{rotulo}</Link>;
  const nada = !aguardando.length && !andamento.length && !ultima && !pmoc && !atencao.length && !precisamAtencao.length;
  // Com o filtro ligado, o chamado já abre com o local escolhido
  const novoChamado = local ? `/portal/chamados/novo?local=${local}` : "/portal/chamados/novo";

  return (
    <div className="space-y-6">
      {andamento.length > 0 && <AtualizarSozinha />}
      <PortalTitulo
        titulo="Início"
        // PC-25: o nome do cliente já está no topo; aqui só a frase de boas-vindas que a empresa escreveu
        descricao={branding.boasVindas || undefined}
        acoes={(locais.length > 1 || permissoes.abrirChamados) ? (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <FiltroLocalPortal locais={locais} valor={local ?? ""} />
            {permissoes.abrirChamados && <Link href={novoChamado} className="btn-primary hidden sm:inline-flex" data-abrir-chamado-inicio><Headset className="w-4 h-4" aria-hidden /> Abrir chamado</Link>}
          </div>
        ) : undefined}
      />
      {/* No celular, a ação principal ocupa a largura toda, logo abaixo do título (direção A, #607) */}
      {permissoes.abrirChamados && (
        <Link href={novoChamado} className="btn-primary w-full justify-center min-h-[48px] sm:hidden" data-abrir-chamado-inicio-celular>
          <Headset className="w-4 h-4" aria-hidden /> Abrir chamado
        </Link>
      )}

      <AguardandoVoce itens={aguardando} />

      <AtencaoPortal itens={precisamAtencao} limite={LIMITE_LISTA} />

      {nada && (
        <div className="bg-white rounded-card border border-surface-border shadow-card">
          <PrimeiraVez icone={CalendarDays} frase="Nenhuma pendência."
            texto={oQueApareceNoInicio({ chamados: verChamados, visitas: !!permissoes.verOS, orcamentos: !!filtroOrcamentos, faturas: !!permissoes.verFinanceiro })} />
        </div>
      )}

      {andamento.length > 0 && (
        <PortalSecao titulo="Em andamento" apoio={andamento.length}
          corpo="lista" acao={verTodos("/portal/chamados", "Chamados")} data-inicio-andamento={andamento.length}>
          {andamento.slice(0, LIMITE_LISTA_ANDAMENTO).map((o) => <LinhaOsPortal key={o.id} os={o} quando={quandoOTecnicoVem(o, hojeChave)} />)}
        </PortalSecao>
      )}

      {(ultima || pmoc) && (
        // Lado a lado só quando há os dois (sozinho, o bloco ocupa a largura toda)
        <div className={ultima && pmoc ? "grid gap-6 lg:grid-cols-2 items-start" : undefined}>
          {ultima && (
            <PortalSecao titulo="Última visita" corpo="lista" acao={permissoes.verOS ? verTodos("/portal/agenda", "Agenda") : verTodos("/portal/chamados", "Chamados")} data-inicio-ultima-visita>
              <PortalLinha
                principal={<Link href={`/portal/chamados/${ultima.id}`} className="hover:text-acento max-md:-my-3 max-md:inline-block max-md:py-3">{ultima.servico ?? ultima.numero}</Link>}
                apoio={<>
                  <span className="flex flex-wrap gap-x-3">
                    {ultima.local && !local && <span className="min-w-0">{ultima.local}</span>}
                    <span className="tabular-nums">{diaBR(ultima.dia).slice(0, 5)}</span>
                  </span>
                  {/* quem atendeu numa linha própria, que quebra (com as especialidades, quando a empresa mostra) */}
                  {ultima.tecnicos && <span className="mt-0.5 block whitespace-normal" data-ultima-visita-tecnicos>{ultima.tecnicos}</span>}
                </>}
                direita={ultima.relatorio ? (
                  <a href={linkDoRelatorioNoPortal(ultima.relatorio)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-medium text-acento hover:underline max-md:min-h-[44px] max-md:pl-3" data-ultima-visita-relatorio>Relatório</a>
                ) : undefined} />
            </PortalSecao>
          )}
          {pmoc && (
            <PortalSecao titulo="PMOC" corpo="lista" acao={verTodos(destinoPmoc, destinoPmoc === "/portal/equipamentos" ? "Equipamentos" : "Documentos")} data-inicio-pmoc>
              <PortalLinha href={destinoPmoc}
                principal={<PontoEstado tom={pmoc.tom} rotulo={pmoc.principal} />}
                apoio={pmoc.apoio.length ? <span className="flex flex-wrap gap-x-3">{pmoc.apoio.map((t) => <span key={t} className="min-w-0">{t}</span>)}</span> : undefined}
                data-pmoc-linha={pmoc.tom} />
            </PortalSecao>
          )}
        </div>
      )}

      {equipamentos && atencao.length > 0 && (
        <PortalSecao titulo="Equipamentos" apoio={atencao.length} corpo="lista" acao={verTodos("/portal/equipamentos", "Equipamentos")} data-inicio-equipamentos>
          {atencao.slice(0, 4).map((e) => (
            <PortalLinha key={e.id} href={`/portal/equipamentos/${e.id}`} principal={e.nome}
              apoio={<>
                <span className="flex flex-wrap gap-x-3">{partesSemRepetir([local ? null : e.local, e.setor]).map((t) => <span key={t} className="min-w-0">{t}</span>)}</span>
                {/* a situação embaixo do nome (no celular, à direita ela espremia o nome) */}
                <span className="mt-1.5 block"><Situacao e={e} hoje={hojeBR} tamanho="sm" /></span>
              </>} />
          ))}
        </PortalSecao>
      )}
    </div>
  );
}
