import type { Metadata } from "next";
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import Link from "next/link";
import { aPagarDaFatura } from "@/lib/financeiro/retencoes";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, getPortalBranding, escopoDasOs, locaisDoPortal } from "@/lib/portal-server";
import { escopoDoContrato, locaisDoContato } from "@/lib/portal/escopo-local";
import { CalendarDays, Headset } from "lucide-react";
import { acessoPedidoNoPortal, pendentesDoCliente } from "@/lib/pedido-cliente/portal-server";
import { chaveDiaBR, chaveDiaCivil, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { pendenciasDoCliente } from "@/lib/os/aceite-server";
import { caminhoPublicoAceite } from "@/lib/os/aceite";
import { podeResponder } from "@/lib/orcamentos/ciclo";
import { orcamentosQueOContatoAprova } from "@/lib/portal/orcamento-local-server";
import { laudosSemPlanoDoPortal, planosDoPortal } from "@/lib/pmoc-portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { chamadosAbertos, ehParaDecidir, itensAguardando, laudosAVencer, LINHAS_POR_BLOCO, pmocNumaLinha, proximaVisita, quandoOTecnicoVem, visitasAReagendar, type ItemAguardando } from "@/lib/portal/inicio";
import { osDoPortal, SELECT_OS_PORTAL, quemVemNaVisita, tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";
import { boletosDoInicio } from "@/lib/portal/boletos-inicio-server";
import { PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { ItensInicio } from "@/components/portal/itens-inicio";
import { LinhaOsPortal } from "@/components/portal/linha-os-portal";
import { AtualizarSozinha } from "@/components/portal/atualizar-sozinha";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { equipamentosQuePrecisamDeAtencao } from "@/lib/ocorrencias/portal-server";
import { AtencaoPortal } from "@/components/portal/atencao-portal";
import { FiltroLocalPortal } from "@/components/portal/filtro-local-portal";
import { linkDoOrcamentoNoPortal, linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Portal · Início" };
export const dynamic = "force-dynamic";

const ABERTOS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;
const LIMITE_LISTA = 5;

/**
 * O INÍCIO do portal: quatro perguntas, sempre na mesma ordem, cada linha a um clique da ação.
 *  1. "Chamados abertos", com quando o técnico vem;
 *  2. "Próxima visita": uma só, com o dia, a hora e quem vem (o resto da programação fica na Agenda: PC-18);
 *  3. "Para aprovar ou assinar": orçamento, fatura e serviço concluído;
 *  4. "Boletos em aberto", com o vencimento, o valor e Pagar.
 * O bloco vazio diz isso numa linha: a pessoa sabe que não há nada, sem procurar. Cada bloco só aparece com a permissão
 * do contato (e o módulo ligado). Abaixo, só quando existem, os Avisos (laudo do ar, PMOC, visita a reagendar, pedido
 * de compra e contrato perto do fim) e os equipamentos que precisam de atenção.
 * Com dois locais ou mais, o filtro "Todos os locais" (o mesmo de Documentos e Agenda) vale para o que é de um local:
 * chamados, visitas, PMOC e equipamentos. O que falta aprovar, os boletos e os outros avisos mostram sempre tudo: o que
 * pede a pessoa não fica escondido atrás de um filtro (e fatura e contrato não são de um local só).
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
  const verBoletos = !!(permissoes.verFinanceiro && permissoes.verBoletos);
  const escopo = escopoDasOs({ ...user, permissoes });
  // Acessos por local (#607, item f): o Usuário de local só vê orçamento para aprovar com "Aprovar orçamento do local"
  const filtroOrcamentos = modulos.orcamentos ? await orcamentosQueOContatoAprova(user, !!permissoes.verValores) : null;
  const [abertas, tiposDeVisita, medicoesPend, boletos, contratosVencendo, orcamentos, todosOsPlanos, locaisComLaudo, todosOsEquipamentos, precisamAtencao] = await Promise.all([
    verChamados ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, unidadeId: local, status: { in: [...ABERTOS] }, ...escopo }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" },
    }) : Promise.resolve([]),
    verChamados ? tiposDeVisitaProgramada(empresaId) : Promise.resolve(new Set<string>()),
    permissoes.verFinanceiro ? prisma.medicao.findMany({ where: { empresaId, clienteId, status: "AGUARDANDO_APROVACAO" }, select: { id: true, mes: true, ano: true, valorLiquido: true, valorRetencoes: true } }) : Promise.resolve([]),
    // Caçada do portal P-4: o bloco leva às Faturas, que pedem "Ver financeiro"; só "Ver boletos" dava um link para "Sem acesso"
    verBoletos ? boletosDoInicio({ empresaId, clienteId, verValores: !!permissoes.verValores, limite: LINHAS_POR_BLOCO }) : Promise.resolve(null),
    permissoes.verDocumentos && modulos.contratos ? prisma.contrato.findMany({ where: { empresaId, clienteId, status: "ATIVO", dataFim: { gte: hoje, lte: em30dias }, ...escopoDoContrato(user) }, select: { numero: true, dataFim: true } }) : Promise.resolve([]),
    // O orçamento enviado ao cliente: quem vê valores, ou o contato a quem ele foi endereçado (lib/portal/orcamento-local-server)
    filtroOrcamentos ? prisma.orcamento.findMany({
      where: filtroOrcamentos,
      select: { id: true, codigo: true, nome: true, tipo: true, status: true, totalGeral: true, valorMensal: true, validadeEm: true, tokenPublico: true, unidade: { select: { nome: true } } },
      orderBy: { criadoEm: "asc" },
    }) : Promise.resolve([]),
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

  // ── O que falta aprovar ou assinar, e os avisos ──
  const laudos = laudosAVencer(locaisComLaudo);
  const itens = itensAguardando({
    verValores: !!permissoes.verValores,
    verValoresOrcamentos: !!permissoes.verValores || user.papel === "LOCAL",
    laudos,
    orcamentos: orcamentos.filter((o) => podeResponder(o)).map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, proposta: o.tipo === "PROPOSTA_CONTRATO", total: valorDaNegociacao(o),
      validade: o.validadeEm ? chaveDiaCivil(o.validadeEm) : null, href: linkDoOrcamentoNoPortal(o.tokenPublico), local: locais.length > 1 ? o.unidade?.nome : null,
    })),
    faturasAprovar: medicoesPend.map((m) => ({ id: m.id, mes: m.mes, ano: m.ano, valor: Number(m.valorLiquido), pagar: aPagarDaFatura(m) })),
    podeAprovarFaturas: !!permissoes.aprovarMedicoes,
    confirmar: pendencias.map((p) => ({
      osId: p.osId, numero: p.numero, servico: p.servico, concluidaEm: p.concluidaEm ? chaveDiaBR(new Date(p.concluidaEm)) : null, href: caminhoPublicoAceite(p.token), local: locais.length > 1 ? p.local : null,
    })),
    pedidosSemCompra: semPedido,
    contratosVencendo: contratosVencendo.map((c) => ({ numero: c.numero, fim: chaveDiaCivil(c.dataFim!), dias: Math.max(0, diasAteDiaCivil(c.dataFim) ?? 0) })),
  });

  // ── Os chamados abertos e a próxima visita (quem só abre chamados não vê a programação) ──
  const agora = new Date();
  const hojeChave = chaveDiaBR(agora);
  const oss = abertas.map((o) => osDoPortal(o, tiposDeVisita, agora)).filter((o) => o.natureza === "chamado" || permissoes.verOS);
  const chamados = chamadosAbertos(oss);
  const proxima = proximaVisita(oss);
  const quemVem = proxima ? await quemVemNaVisita({ empresaId, clienteId, osId: proxima.id }) : null;

  // ── Os avisos: além dos que `itensAguardando` traz, o PMOC fora do dia e as preventivas que ficaram para trás ──
  const planos = local ? todosOsPlanos.filter((p) => p.locais.some((l) => l.unidadeId === local)) : todosOsPlanos;
  const equipamentos = todosOsEquipamentos && local ? todosOsEquipamentos.filter((e) => e.localId === local) : todosOsEquipamentos;
  // O laudo vencido já tem a linha dele
  const pmoc = modulos.pmoc ? pmocNumaLinha({ planos, equipamentos }) : null;
  const destinoPmoc = pmoc?.destino === "equipamentos" && permissoes.verEquipamentos ? "/portal/equipamentos" : permissoes.verDocumentos ? "/portal/documentos" : "/portal/equipamentos";
  const aReagendar = visitasAReagendar(oss);
  const paraDecidir = itens.filter(ehParaDecidir);
  const doFim = itens.filter((i) => !ehParaDecidir(i));
  const avisos: ItemAguardando[] = [
    ...doFim.filter((i) => i.tipo === "laudo"),
    ...(pmoc && pmoc.tom !== "concluida" ? [{ chave: "pmoc", tipo: "pmoc" as const, principal: "PMOC", apoio: pmoc.apoio, valor: null, estado: { tom: pmoc.tom, rotulo: pmoc.principal }, href: destinoPmoc, externo: false, acao: "Ver" }] : []),
    ...(aReagendar ? [{ chave: "reagendar", tipo: "reagendar" as const, principal: aReagendar === 1 ? "1 visita a reagendar" : `${aReagendar} visitas a reagendar`, apoio: [], valor: null, estado: null, href: "/portal/agenda", externo: false, acao: "Ver" }] : []),
    ...doFim.filter((i) => i.tipo !== "laudo"),
  ];

  const verTodos = (href: string) => <Link href={href} className="text-acento hover:underline font-medium">Ver todos</Link>;
  const vazio = (texto: string) => <p className="px-5 py-4 text-sm text-ink-muted" data-inicio-vazio>{texto}</p>;
  // Quem não vê chamado, orçamento nem fatura não tem bloco nenhum (os boletos pedem Ver financeiro)
  const podeDecidir = verChamados || !!filtroOrcamentos || !!permissoes.verFinanceiro;
  // Com o filtro ligado, o chamado já abre com o local escolhido
  const novoChamado = local ? `/portal/chamados/novo?local=${local}` : "/portal/chamados/novo";

  return (
    <div className="space-y-6">
      {oss.length > 0 && <AtualizarSozinha />}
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

      {podeDecidir && (
        <div className="grid gap-6 lg:grid-cols-2" data-inicio-blocos>
          {verChamados && (
            <PortalSecao titulo="Chamados abertos" apoio={chamados.length || undefined} corpo="lista" acao={verTodos("/portal/chamados")} data-inicio-chamados={String(chamados.length)}>
              {chamados.length ? chamados.slice(0, LINHAS_POR_BLOCO).map((o) => <LinhaOsPortal key={o.id} os={o} quando={quandoOTecnicoVem(o, hojeChave)} />) : vazio("Nenhum chamado aberto.")}
            </PortalSecao>
          )}
          {verChamados && (
            <PortalSecao titulo="Próxima visita" corpo="lista"
              acao={permissoes.verOS ? <Link href="/portal/agenda" className="text-acento hover:underline font-medium">Agenda</Link> : undefined} data-inicio-visita>
              {proxima ? <LinhaOsPortal os={proxima} quando={quandoOTecnicoVem(proxima, hojeChave)} tecnicos={quemVem ?? undefined} /> : vazio("Nenhuma visita marcada.")}
            </PortalSecao>
          )}
          {podeDecidir && (
            <PortalSecao titulo="Para aprovar ou assinar" apoio={paraDecidir.length || undefined} corpo="lista" data-inicio-aprovar={String(paraDecidir.length)}>
              {paraDecidir.length ? <ItensInicio itens={paraDecidir} limite={LINHAS_POR_BLOCO} /> : vazio("Nada para aprovar ou assinar.")}
            </PortalSecao>
          )}
          {boletos && (
            <PortalSecao titulo="Boletos em aberto" apoio={boletos.total || undefined} corpo="lista" acao={verTodos("/portal/financeiro")} data-inicio-boletos={String(boletos.total)}>
              {boletos.itens.length ? <ItensInicio itens={boletos.itens} /> : vazio("Nenhum boleto em aberto.")}
            </PortalSecao>
          )}
        </div>
      )}

      {avisos.length > 0 && (
        <PortalSecao titulo="Avisos" apoio={avisos.length} corpo="lista" data-inicio-avisos={String(avisos.length)}>
          <ItensInicio itens={avisos} />
        </PortalSecao>
      )}

      <AtencaoPortal itens={precisamAtencao} limite={LIMITE_LISTA} />

      {!podeDecidir && !avisos.length && !precisamAtencao.length && (
        <div className="bg-white rounded-card border border-surface-border shadow-card">
          <PrimeiraVez icone={CalendarDays} frase="Nenhuma pendência." />
        </div>
      )}
    </div>
  );
}
