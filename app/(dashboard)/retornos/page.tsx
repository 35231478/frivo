import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { formatarMoeda } from "@/lib/utils";
import { dataBR } from "@/lib/pmoc";
import { rotuloMes } from "@/lib/periodo";
import { Kpi } from "@/components/ui/kpi";
import { StatusPill } from "@/components/ui/status-pill";
import { FiltroListaRetornos } from "@/components/retornos/filtro-retornos";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { LIMITE_LISTA_RETORNOS, resumoRetornos, retornosPrevistos, type LinhaRetornoPrevisto } from "@/lib/retornos/lista-server";
import { contarRetornosAConfirmar } from "@/lib/retornos/pendencia-server";
import { ROTULO_PENDENCIA_RETORNO, URL_CONFIRMAR_MANUTENCAO, lerFiltroRetornos } from "@/lib/retornos/regras";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Retornos previstos" };
export const dynamic = "force-dynamic";

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const valor = (v: number | null) => (v === null ? "Sem valor" : formatarMoeda(v));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** As colunas da lista (o componente único das listas: esconder, arrastar, largura e "Restaurar padrão", salvo por usuário) */
const COLUNAS_RETORNOS: ColunaPro[] = [
  { id: "data", titulo: "Data", largura: 80, minimo: 64 },
  { id: "cliente", titulo: "Cliente", obrigatoria: true, minimo: 180 },
  { id: "local", titulo: "Local", largura: 180, classe: "truncate" },
  { id: "equipamentos", titulo: "Equipamentos", alinhar: "direita", largura: 130 },
  { id: "ultimaVisita", titulo: "Última visita", largura: 128 },
  { id: "valor", titulo: "Valor estimado", alinhar: "direita", largura: 140 },
  { id: "situacao", titulo: "Situação", largura: 160 },
];

/**
 * RETORNO PROGRAMADO, PR 4 (rascunho aprovado, tela 3): os retornos por mês, com a quantidade e o valor estimado.
 * É previsão: não entra em faturamento nem nos números de OS. Retorno › visualizar; a ação de confirmar pede gerenciar.
 * Módulo desligado redireciona e explica.
 */
export default async function RetornosPrevistosPage({ searchParams }: { searchParams: Promise<{ filtro?: string; busca?: string }> }) {
  const u = (await exigirModuloNaPagina("retornos"))!.user!;
  if (!pode(u.permissoes, "retornos", "visualizar", u.role)) redirect("/sem-permissao");
  const gerencia = pode(u.permissoes, "retornos", "gerenciar", u.role);
  const sp = await searchParams;
  const filtro = lerFiltroRetornos(sp.filtro);
  const busca = (sp.busca ?? "").trim().slice(0, 100);
  const [resumo, lista, pendentes] = await Promise.all([
    resumoRetornos(u.empresaId),
    retornosPrevistos(u.empresaId, filtro, busca),
    gerencia ? contarRetornosAConfirmar(u.empresaId) : null,
  ]);
  // Sem gerenciar, a linha leva à ficha do cliente (a tela de confirmar pede gerenciar)
  const hrefDa = (l: LinhaRetornoPrevisto) => (gerencia ? l.href : `/clientes/${l.cliente.id}`);

  return (
    <div className="space-y-5" data-pagina-retornos>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><CalendarClock className="w-5 h-5 text-ink-muted" aria-hidden /></div>
          <div>
            <h1 className="page-title">Retornos previstos</h1>
            <p className="page-subtitle">Previsão dos próximos serviços de clientes sem contrato. Não entra em faturamento nem nos números de OS.</p>
          </div>
        </div>
        {pendentes && pendentes.retornosAConfirmar > 0 && (
          <Link href={URL_CONFIRMAR_MANUTENCAO} data-ir-confirmar
            className="inline-flex items-center gap-2 rounded-lg bg-acento px-3.5 py-2 text-sm font-medium text-white hover:bg-acento/90">
            {ROTULO_PENDENCIA_RETORNO} ({pendentes.retornosAConfirmar})
          </Link>
        )}
      </div>

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-resumo-retornos>
        <Kpi rotulo="Próximos 30 dias">
          {resumo.proximos30.quantidade}
          <span className="block text-xs font-sans font-normal text-ink-muted">{formatarMoeda(resumo.proximos30.valor)}</span>
        </Kpi>
        <Kpi rotulo="Próximos 90 dias">
          {resumo.proximos90.quantidade}
          <span className="block text-xs font-sans font-normal text-ink-muted">{formatarMoeda(resumo.proximos90.valor)}</span>
        </Kpi>
        <Kpi rotulo="Confirmados no ano">{resumo.confirmadosNoAno}</Kpi>
        <Kpi rotulo="Desistências no ano">{resumo.desistenciasNoAno}</Kpi>
      </dl>

      <FiltroListaRetornos filtro={filtro} busca={busca} />

      {lista.total === 0 ? (
        <div className="card">
          {busca || filtro !== "todos" ? <SemResultado busca={busca} /> : <PrimeiraVez frase="Nenhum retorno previsto." texto="O retorno é combinado na ficha do cliente sem contrato." acao={<Link href="/clientes" className="btn-secondary">Ver clientes</Link>} />}
        </div>
      ) : (
        <TabelaPro
          tela="retornos" colunas={COLUNAS_RETORNOS} atributos={{ "data-lista-retornos": true }}
          barra={<span className="text-sm text-ink-muted">{plural(lista.total, "retorno", "retornos")}</span>}
          linhas={lista.meses.flatMap((g) => g.linhas.map((l): LinhaPro => ({
            id: l.id, href: hrefDa(l), atributos: { "data-retorno": l.id },
            grupo: { chave: g.mes, titulo: rotuloMes(g.mes), resumo: `${plural(g.quantidade, "retorno", "retornos")}${g.valor > 0 ? ` · ${formatarMoeda(g.valor)}` : ""}` },
            celulas: {
              data: <span className="tabular-nums">{diaMes(l.dataPrevista)}</span>,
              cliente: (
                <>
                  <Link href={hrefDa(l)} className="font-medium text-ink hover:text-acento hover:underline">{l.cliente.nome}</Link>
                  {l.servico && <span className="block text-xs text-ink-muted">{l.servico}</span>}
                </>
              ),
              local: <span className="text-ink-muted">{l.local ?? "Sem local"}</span>,
              equipamentos: l.equipamentos,
              ultimaVisita: <span className="text-ink-muted">{l.ultimaVisita ? dataBR(l.ultimaVisita) : "Sem visita"}</span>,
              valor: valor(l.valorEstimado),
              situacao: <StatusPill tom={l.selo.tom} tamanho="sm">{l.selo.texto}</StatusPill>,
            },
          })))}
          cartoes={
            <div className="rounded-card border border-surface-border bg-white shadow-card" data-cartoes-retornos>
              {lista.meses.map((g) => (
                <section key={g.mes} data-mes={g.mes} className="border-b border-surface-border last:border-b-0">
                  <h2 className="flex flex-wrap items-baseline justify-between gap-2 bg-surface-alt/60 px-4 py-2.5">
                    <span className="section-title">{rotuloMes(g.mes)}</span>
                    <span className="text-sm text-ink-muted tabular-nums">{plural(g.quantidade, "retorno", "retornos")}{g.valor > 0 ? ` · ${formatarMoeda(g.valor)}` : ""}</span>
                  </h2>
                  <ul className="divide-y divide-surface-border">
                    {g.linhas.map((l) => (
                      <li key={l.id} data-retorno={l.id}>
                        <Link href={hrefDa(l)} className="block px-4 py-3 hover:bg-surface-alt/40">
                          <span className="flex items-start justify-between gap-2">
                            <span className="font-medium text-ink">{diaMes(l.dataPrevista)} · {l.cliente.nome}</span>
                            <StatusPill tom={l.selo.tom} tamanho="sm" className="shrink-0">{l.selo.texto}</StatusPill>
                          </span>
                          <span className="mt-0.5 block text-sm text-ink-muted">
                            {[l.local, plural(l.equipamentos, "equip.", "equip."), valor(l.valorEstimado)].filter(Boolean).join(" · ")}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          }
        />
      )}
      {lista.cortada && (
        <p className="text-sm text-ink-muted">Mostrando os {LIMITE_LISTA_RETORNOS} primeiros. A busca encontra os demais.</p>
      )}
    </div>
  );
}
