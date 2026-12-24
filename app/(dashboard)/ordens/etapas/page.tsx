import type { Metadata } from "next";
import { acento } from "@/lib/ui/tokens";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { ConteudoUrl, FiltroSelectUrl, ListaUrl, PaginacaoUrl } from "@/components/listagem/lista-url";
import { Dica } from "@/components/ui/dica";
import Link from "next/link";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { OS_DE_PE, marcarPrazosVencidos, whereEtapaVenceHoje } from "@/lib/prazo-server";
import { STATUS_VENCE_HOJE } from "@/lib/prazo-helpers";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { cn, formatarDataHora, LABELS_STATUS_OS_PRAZO, LABELS_RESPONSAVEL_PRAZO } from "@/lib/utils";
import { AlertTriangle, Clock } from "lucide-react";
import { TopoListaPrazos } from "@/components/os/topo-lista-prazos";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { ativoOuEscolhido, opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

export const metadata: Metadata = { title: "Etapas com prazo" };

const PESO_STATUS: Record<string, number> = { ATRASADO: 0, ATIVO: 1, CONCLUIDO: 2, CANCELADO: 3 };

/** Princípio 7: a explicação da tela sai do corpo e vira o ⓘ do título. */
const AJUDA = "Acompanhamento das etapas com prazo adicionadas às OS (compra de peça, aprovação…), da mais urgente para a menos: atrasadas primeiro, depois pela data limite da etapa atual. Os modelos de etapas ficam em Configurações › Etapas com prazo; para ver as OS com o prazo vencido, use o filtro Prazo da lista de OS.";

export default async function EtapasComPrazoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { status = "", templateId = "" } = sp;
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;

  await marcarPrazosVencidos(empresaId);

  // auditoria 05/12, O1: o mesmo escopo "Ver só os próprios" da lista de OS (COM-1)
  const where: any = { ordemServico: comEscopo({ empresaId, ...OS_DE_PE }, filtroOrdens(session.user)) };
  // DSH-02: "Vence hoje" (o número do Painel) é o prazo ativo com a etapa vencendo hoje; os demais são o status gravado
  if (status === STATUS_VENCE_HOJE) Object.assign(where, { status: "ATIVO", etapas: { some: whereEtapaVenceHoje(new Date()) } });
  // Situação que não existe (endereço antigo ou digitado): a lista abre sem ela, em vez da página de erro
  else if (daLista(status, LABELS_STATUS_OS_PRAZO)) where.status = status;
  if (templateId) where.templateId = templateId;

  // A ordem é por URGÊNCIA (calculada): lê só as chaves da ordem de todas as do filtro, ordena e busca a página pelos ids
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  const [chaves, templates] = await Promise.all([
    prisma.osPrazo.findMany({
      where, orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
      select: { id: true, status: true, etapaAtual: true, etapas: { orderBy: { ordem: "asc" }, select: { ordem: true, prazoLimite: true } } },
    }),
    prisma.prazoTemplate.findMany({ where: { empresaId, ...ativoOuEscolhido(templateId) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const total = chaves.length;
  // Atrasados primeiro, depois pelo limite da etapa atual
  const atualDe = <E extends { ordem: number }>(p: { etapaAtual: number; etapas: E[] }) => p.etapas.find((e) => e.ordem === p.etapaAtual) ?? p.etapas[p.etapas.length - 1];
  const emOrdem = chaves
    .map((p) => { const limite = atualDe(p)?.prazoLimite; return { id: p.id, peso: PESO_STATUS[p.status] ?? 9, limite: limite ? limite.getTime() : Infinity }; })
    .sort((a, b) => a.peso - b.peso || (a.limite === b.limite ? 0 : a.limite - b.limite));
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  const idsDaPagina = emOrdem.slice(skip, skip + take).map((x) => x.id);
  const prazos = await prisma.osPrazo.findMany({
    where: { AND: [where, { id: { in: idsDaPagina } }] },
    include: {
      etapas: { orderBy: { ordem: "asc" } },
      template: { select: { cor: true } },
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
    },
  });
  const porId = new Map(prazos.map((p) => [p.id, p]));
  const paginaDePrazos = idsDaPagina.flatMap((id) => { const p = porId.get(id); return p ? [{ p, atual: atualDe(p) }] : []; });
  const opcoesStatus = [
    ...Object.entries(LABELS_STATUS_OS_PRAZO).map(([value, label]) => ({ value, label })),
    { value: STATUS_VENCE_HOJE, label: "Vence hoje" },
  ];
  const opcoesModelo = templates.map((t) => opcaoDoFiltro(t.id, t.nome, t.ativo));

  return (
    <ListaUrl chave="prazos" paramBusca="q" qAtual="">
    <div className="space-y-3">
      <TopoListaPrazos
        total={total} ajuda={<Dica texto={AJUDA} rotulo="Etapas com prazo" lado="direita" />} status={opcoesStatus} modelos={opcoesModelo}
        campoStatus={<FiltroSelectUrl param="status" vazio="Todos os status" rotulo="Filtrar por status" className="w-full" opcoes={opcoesStatus} />}
        campoModelo={<FiltroSelectUrl param="templateId" vazio="Todos os modelos" rotulo="Filtrar por modelo de etapas" className="w-full" opcoes={opcoesModelo} />}
      />

      <div className="card overflow-hidden">
        <ConteudoUrl>
        {paginaDePrazos.length === 0 ? (
          temFiltro({ ...sp, status: opcoesStatus.some((o) => o.value === status) ? status : undefined }) ? <SemResultado /> : <PrimeiraVez frase="Nenhuma etapa com prazo." texto="As etapas entram pela OS, em Adicionar etapas." acao={<Link href="/ordens" className="btn-secondary">Ver ordens de serviço</Link>} />
        ) : (
          <div className="divide-y divide-surface-border">
            {paginaDePrazos.map(({ p, atual }) => {
              const atrasado = p.status === "ATRASADO";
              return (
                <Link key={p.id} href={`/ordens/${p.ordemServico.id}`} className="flex flex-col sm:flex-row sm:items-center sm:justify-between px-4 py-3 hover:bg-primary-50/40 transition-colors gap-1.5 sm:gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.template?.cor ?? acento.DEFAULT }} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">
                        <span className="font-mono text-primary-600">{p.ordemServico.numero}</span> · {p.nome}
                      </p>
                      <p className="text-xs text-ink-muted truncate">
                        {nomeExibido(p.ordemServico.cliente)}
                        {atual && ` · Etapa atual: ${atual.nome} (${LABELS_RESPONSAVEL_PRAZO[atual.responsavel]})`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 pl-6 sm:pl-0">
                    {atual && (
                      <span className={cn("text-xs flex items-center gap-1", atrasado ? "text-atrasado-texto font-semibold" : "text-ink-muted")}>
                        {atrasado ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        {formatarDataHora(atual.prazoLimite)}
                      </span>
                    )}
                    <span className={cn(
                      "text-xs font-medium px-2 py-0.5 rounded-full",
                      p.status === "CONCLUIDO" ? "bg-success-50 text-success-700" :
                      atrasado ? "bg-atrasado-claro text-atrasado-texto" :
                      p.status === "CANCELADO" ? "bg-surface-linha text-ink-muted" : "bg-primary-50 text-primary-700",
                    )}>{LABELS_STATUS_OS_PRAZO[p.status]}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="registros" />
        </div>
      </div>
    </div>
    </ListaUrl>
  );
}
