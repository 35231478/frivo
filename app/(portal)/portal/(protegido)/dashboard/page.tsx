import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, getPortalBranding, STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { cn, formatarData, formatarMoeda, LABELS_STATUS_OS, nomeMes } from "@/lib/utils";
import { AlertTriangle, CalendarDays, FileText, Headset, Snowflake, Wallet } from "lucide-react";
import { acessoPedidoNoPortal, pendentesDoCliente } from "@/lib/pedido-cliente/portal-server";
import { diaCivilPassou, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { AceitesPendentes } from "@/components/portal/aceites-pendentes";
import { aceiteObrigatorioNoPortal, pendenciasDoCliente } from "@/lib/os/aceite-server";
import { planosDoPortal, LABEL_SITUACAO_PORTAL } from "@/lib/pmoc-portal-server";
import { equipamentosDoPortal } from "@/lib/portal/equipamentos-server";
import { contarSituacoes, LABEL_SITUACAO_EQUIP } from "@/lib/portal/equipamentos";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { Situacao } from "@/components/portal/equipamentos-portal";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";

export const metadata: Metadata = { title: "Portal — Início" };
export const dynamic = "force-dynamic";

const ABERTOS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

/**
 * O INÍCIO do portal: o que pede atenção (confirmações, avisos), os números do momento e, em blocos, as próximas visitas,
 * os chamados abertos, o financeiro, os documentos e o PMOC e os equipamentos que pedem atenção. Cada bloco só aparece
 * com a permissão do contato.
 */
export default async function PortalDashboard() {
  const { user } = await requirePortalSession();
  const { clienteId, empresaId } = user;
  // Loja de Módulos: a permissão que depende de um módulo desligado (Financeiro, Equipamentos) vale false aqui
  const modulos = await modulosDoPortal(empresaId);
  const permissoes = permissoesComModulos(user.permissoes, modulos);
  const branding = await getPortalBranding(empresaId);
  // Previsão, vencimento e vigência são dias civis: "hoje" pelo calendário de Brasília
  const hoje = hojeDiaCivil();
  const em7dias = hojeDiaCivil(new Date(), 7);
  const em30dias = hojeDiaCivil(new Date(), 30);
  // OS/agenda só para quem tem verOS (ou abrirChamados, que acompanha o que abre)
  const verChamados = !!(permissoes.verOS || permissoes.abrirChamados);

  const [osAbertas, chamados, proximas, atrasada, medicoesPend, boletos, contratosVencendo, relatorios, planos, equipamentos] = await Promise.all([
    verChamados ? prisma.ordemServico.count({ where: { empresaId, clienteId, status: { in: [...ABERTOS] } } }) : Promise.resolve(0),
    verChamados ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, status: { in: [...ABERTOS] } },
      select: { id: true, numero: true, chamadoNumero: true, descricao: true, status: true }, orderBy: { criadoEm: "desc" }, take: 5,
    }) : Promise.resolve([]),
    permissoes.verOS ? prisma.ordemServico.findMany({
      where: { empresaId, clienteId, status: "AGENDADA", previsaoConclusao: { gte: hoje } },
      orderBy: { previsaoConclusao: "asc" }, select: { id: true, numero: true, descricao: true, previsaoConclusao: true, unidade: { select: { nome: true } } }, take: 4,
    }) : Promise.resolve([]),
    // UX-8 (Y16): a AGENDADA que ficou para trás aparece como "a reagendar" (não some do radar do cliente)
    permissoes.verOS ? prisma.ordemServico.findFirst({
      where: { empresaId, clienteId, status: { in: ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] }, previsaoConclusao: { lt: hoje } },
      orderBy: { previsaoConclusao: "asc" }, select: { id: true, numero: true, previsaoConclusao: true },
    }) : Promise.resolve(null),
    prisma.medicao.findMany({ where: { empresaId, clienteId, status: "AGUARDANDO_APROVACAO" }, select: { id: true, mes: true, ano: true, valorLiquido: true } }),
    prisma.contaReceber.findMany({
      where: { empresaId, clienteId, status: { in: [...STATUS_CONTA_PORTAL] } },
      select: { id: true, descricao: true, dataVencimento: true, status: true, valor: true, valorRecebido: true }, orderBy: { dataVencimento: "asc" },
    }),
    modulos.contratos ? prisma.contrato.findMany({ where: { empresaId, clienteId, status: "ATIVO", dataFim: { gte: hoje, lte: em30dias } }, select: { numero: true, dataFim: true } }) : Promise.resolve([]),
    permissoes.verDocumentos ? prisma.relatorioOs.findMany({
      where: { empresaId, ordemServico: { clienteId }, escopo: { in: ["GERAL", "MEDICAO_COMPLETA"] } },
      select: { id: true, numero: true, tipo: true, mesReferencia: true, anoReferencia: true, tokenPublico: true, criadoEm: true }, orderBy: { criadoEm: "desc" }, take: 3,
    }) : Promise.resolve([]),
    permissoes.verDocumentos && modulos.pmoc ? planosDoPortal(empresaId, clienteId, { verOS: false }) : Promise.resolve([]),
    permissoes.verEquipamentos ? equipamentosDoPortal({ empresaId, clienteId }) : Promise.resolve(null),
  ]);

  // Serviços concluídos à espera da confirmação do cliente (quem vê as OS ou abre chamados)
  const [pendencias, aceiteObrigatorio] = verChamados ? await Promise.all([pendenciasDoCliente(empresaId, clienteId), aceiteObrigatorioNoPortal(empresaId)]) : [[], false];

  // PC-2: o comprador vê quantos serviços aguardam o pedido de compra (os que ele ainda não enviou)
  const pedido = await acessoPedidoNoPortal(user);
  const semPedido = pedido.pode ? (await pendentesDoCliente(empresaId, clienteId)).filter((i) => !i.emConferencia && (modulos.orcamentos || i.tipo !== "orcamento")).length : 0;

  // ── Avisos (o que pede ação) ──
  const vencidos = boletos.filter((b) => diaCivilPassou(b.dataVencimento));
  const vencendo = boletos.filter((b) => !diaCivilPassou(b.dataVencimento) && b.dataVencimento && b.dataVencimento <= em7dias);
  const alertas: { tipo: "info" | "warn" | "danger"; texto: string; href?: string }[] = [];
  if (semPedido > 0) alertas.push({ tipo: "warn", texto: `${semPedido} serviço(s) aguardando o pedido de compra.`, href: "/portal/pedidos-compra" });
  if (permissoes.verFinanceiro && medicoesPend.length > 0) alertas.push({ tipo: "warn", texto: `${medicoesPend.length} fatura(s) aguardando aprovação.`, href: "/portal/financeiro" });
  if (permissoes.verBoletos) {
    if (vencidos.length > 0) alertas.push({ tipo: "danger", texto: `${vencidos.length} boleto(s) vencido(s).`, href: "/portal/financeiro" });
    if (vencendo.length > 0) alertas.push({ tipo: "warn", texto: `${vencendo.length} boleto(s) vencendo nos próximos 7 dias.`, href: "/portal/financeiro" });
  }
  for (const c of contratosVencendo) {
    const dias = Math.max(0, diasAteDiaCivil(c.dataFim) ?? 0);
    alertas.push({ tipo: "info", texto: `Contrato ${c.numero} vence em ${dias} dia(s).` });
  }

  // ── Números do momento ──
  // A visita futura vem primeiro; sem ela, a que ficou para trás ("a reagendar")
  const proxima = proximas[0] ? { ...proximas[0], atrasada: false } : atrasada ? { ...atrasada, atrasada: true } : null;
  const aPagar = boletos.map((b) => saldoDaConta(b)).reduce((s, v) => s + Number(v), 0);
  const situacoes = equipamentos ? contarSituacoes(equipamentos) : null;
  const atencao = equipamentos ? equipamentos.filter((e) => e.situacao === "ATRASADA" || e.situacao === "OCORRENCIA") : [];
  const cards = [
    ...(verChamados ? [{ label: "Chamados abertos", valor: String(osAbertas), href: "/portal/chamados", icone: Headset }] : []),
    ...(permissoes.verOS ? [{
      label: proxima?.atrasada ? "Visita a reagendar" : "Próxima manutenção",
      valor: proxima ? (proxima.atrasada ? `era ${formatarData(proxima.previsaoConclusao)}` : formatarData(proxima.previsaoConclusao)) : "—",
      href: "/portal/agenda", icone: CalendarDays, alerta: !!proxima?.atrasada,
    }] : []),
    ...(permissoes.verFinanceiro ? [{
      label: "Pendências financeiras",
      valor: permissoes.verBoletos && permissoes.verValores && boletos.length ? formatarMoeda(aPagar) : String(medicoesPend.length + (permissoes.verBoletos ? boletos.length : 0)),
      href: "/portal/financeiro", icone: Wallet, alerta: permissoes.verBoletos && vencidos.length > 0,
    }] : []),
    ...(situacoes ? [{ label: "Equipamentos com atenção", valor: `${situacoes.ATRASADA + situacoes.OCORRENCIA} de ${equipamentos!.length}`, href: "/portal/equipamentos", icone: Snowflake, alerta: situacoes.ATRASADA > 0 }] : []),
  ];

  const verTodos = (href: string, rotulo = "Ver todos") => <Link href={href} className="text-acento hover:underline font-medium">{rotulo}</Link>;
  const tomAviso = { danger: "bg-atrasado-claro text-atrasado-texto", warn: "bg-atencao-claro text-atencao-texto", info: "bg-acento-claro text-acento" } as const;

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Início"
        descricao={branding.boasVindas || `${user.clienteNome} · atendimento ${branding.empresaNome}`}
        acoes={permissoes.abrirChamados ? <Link href="/portal/chamados/novo" className="btn-primary" data-abrir-chamado-inicio><Headset className="w-4 h-4" aria-hidden /> Abrir chamado</Link> : undefined}
      />

      <AceitesPendentes pendencias={pendencias} obrigatorio={aceiteObrigatorio && !!permissoes.abrirChamados} />

      {alertas.length > 0 && (
        <ul className="space-y-2" data-avisos-portal aria-label="Avisos">
          {alertas.map((a, i) => (
            <li key={i} className={cn("flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm", tomAviso[a.tipo])}>
              <span className="flex items-center gap-2 min-w-0"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {a.texto}</span>
              {a.href && <Link href={a.href} className="font-medium underline-offset-2 hover:underline shrink-0">Ver</Link>}
            </li>
          ))}
        </ul>
      )}

      {cards.length > 0 && (
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-numeros-portal>
          {cards.map((c) => (
            <Link key={c.label} href={c.href} className="bg-white rounded-card border border-surface-border shadow-card px-4 py-3.5 hover:border-acento/40 transition-colors min-w-0">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted"><c.icone className="w-3.5 h-3.5 text-ink-subtle" aria-hidden /> {c.label}</dt>
              <dd className={cn("mt-1 font-display text-lg font-semibold tabular-nums truncate", c.alerta ? "text-atrasado-texto" : "text-ink")}>{c.valor}</dd>
            </Link>
          ))}
        </dl>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {permissoes.verOS && (
          <PortalSecao titulo="Próximas visitas" corpo="lista" acao={verTodos("/portal/agenda", "Agenda")} data-inicio-visitas>
            {!proximas.length ? <PortalVazio compacto icone={CalendarDays} titulo="Nenhuma visita agendada" /> : proximas.map((o) => (
              <PortalLinha key={o.id} href={`/portal/chamados/${o.id}`} principal={o.descricao.split("\n")[0]}
                apoio={[o.numero, o.unidade?.nome].filter(Boolean).join(" · ")}
                direita={<span className="font-medium text-ink tabular-nums">{formatarData(o.previsaoConclusao)}</span>} />
            ))}
          </PortalSecao>
        )}

        {verChamados && (
          <PortalSecao titulo="Chamados abertos" apoio={osAbertas || undefined} corpo="lista" acao={verTodos("/portal/chamados")} data-inicio-chamados>
            {!chamados.length ? <PortalVazio compacto icone={Headset} titulo="Nenhum chamado aberto" /> : chamados.map((o) => (
              <PortalLinha key={o.id} href={`/portal/chamados/${o.id}`} principal={o.descricao.split("\n")[0]} apoio={o.chamadoNumero ?? o.numero}
                direita={<StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill>} />
            ))}
          </PortalSecao>
        )}

        {permissoes.verFinanceiro && (
          <PortalSecao titulo="Financeiro" corpo="lista" acao={verTodos("/portal/financeiro", "Faturas")} data-inicio-financeiro>
            {!medicoesPend.length && !(permissoes.verBoletos && boletos.length) ? <PortalVazio compacto icone={Wallet} titulo="Nenhuma pendência financeira" /> : (
              <>
                {medicoesPend.slice(0, 3).map((m) => (
                  <PortalLinha key={m.id} href="/portal/financeiro" principal={m.mes ? `Fatura de ${nomeMes(m.mes)}/${m.ano}` : "Fatura"} apoio="Aguardando aprovação"
                    direita={permissoes.verValores ? <span className="tabular-nums">{formatarMoeda(Number(m.valorLiquido))}</span> : undefined} />
                ))}
                {permissoes.verBoletos && boletos.slice(0, 4).map((b) => {
                  const vencido = diaCivilPassou(b.dataVencimento);
                  return (
                    <PortalLinha key={b.id} href="/portal/financeiro" principal={b.descricao} apoio={`Vencimento ${formatarData(b.dataVencimento)}`}
                      direita={<>
                        {vencido && <StatusPill tom="atrasado" tamanho="sm">Vencido</StatusPill>}
                        {permissoes.verValores && <span className="tabular-nums">{formatarMoeda(Number(saldoDaConta(b)))}</span>}
                      </>} />
                  );
                })}
              </>
            )}
          </PortalSecao>
        )}

        {permissoes.verDocumentos && (
          <PortalSecao titulo="Documentos e PMOC" corpo="lista" acao={verTodos("/portal/documentos", "Documentos")} data-inicio-documentos>
            {!planos.length && !relatorios.length ? <PortalVazio compacto icone={FileText} titulo="Nenhum documento disponível" /> : (
              <>
                {planos.slice(0, 2).map((p) => (
                  <PortalLinha key={p.id} href="/portal/documentos" principal={p.nome} apoio={`${p.unidadeNome} · até ${formatarData(p.dataExpiracao)}`}
                    direita={<StatusPill tom={p.situacao === "VIGENTE" ? "ok" : p.situacao === "A_INICIAR" ? "acento" : "previsto"} tamanho="sm">{LABEL_SITUACAO_PORTAL[p.situacao]}</StatusPill>} />
                ))}
                {relatorios.map((r) => (
                  <PortalLinha key={r.id} href={`/relatorio/os/${r.tokenPublico}`} externo
                    principal={r.tipo === "MEDICAO" ? `Fatura de ${nomeMes(r.mesReferencia)}/${r.anoReferencia}` : `Relatório ${r.numero}`}
                    apoio={formatarData(r.criadoEm)} direita={<FileText className="w-4 h-4 text-ink-subtle" aria-hidden />} />
                ))}
              </>
            )}
          </PortalSecao>
        )}

        {equipamentos && (
          <PortalSecao titulo="Equipamentos" apoio={equipamentos.length || undefined} corpo="lista" acao={verTodos("/portal/equipamentos")} data-inicio-equipamentos>
            {!equipamentos.length ? <PortalVazio compacto icone={Snowflake} titulo="Nenhum equipamento cadastrado" /> : !atencao.length ? (
              <PortalVazio compacto icone={Snowflake} titulo={`${LABEL_SITUACAO_EQUIP.EM_DIA}: nada atrasado nem ocorrência aberta`} />
            ) : atencao.slice(0, 4).map((e) => (
              <PortalLinha key={e.id} href={`/portal/equipamentos/${e.id}`} principal={e.nome} apoio={[e.local, e.setor].filter(Boolean).join(" · ")} direita={<Situacao e={e} tamanho="sm" />} />
            ))}
          </PortalSecao>
        )}
      </div>
    </div>
  );
}
