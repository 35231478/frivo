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
import { LIMITE_LISTA_RETORNOS, resumoRetornos, retornosPrevistos, type LinhaRetornoPrevisto } from "@/lib/retornos/lista-server";
import { contarRetornosAConfirmar } from "@/lib/retornos/pendencia-server";
import { LABEL_FILTRO_RETORNOS, ROTULO_PENDENCIA_RETORNO, URL_CONFIRMAR_MANUTENCAO, lerFiltroRetornos } from "@/lib/retornos/regras";

export const metadata: Metadata = { title: "Retornos previstos" };
export const dynamic = "force-dynamic";

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const valor = (v: number | null) => (v === null ? "Sem valor" : formatarMoeda(v));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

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
    <div className="space-y-5 max-w-6xl" data-pagina-retornos>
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
        <div className="rounded-card border border-surface-border bg-white px-4 py-10 text-center text-sm text-ink-muted" data-lista-vazia>
          {busca ? `Nenhum retorno encontrado para "${busca}".` : filtro === "todos" ? "Nenhum retorno programado." : `Nenhum retorno em "${LABEL_FILTRO_RETORNOS[filtro]}".`}
        </div>
      ) : (
        <div className="rounded-card border border-surface-border bg-white shadow-card" data-lista-retornos>
          {lista.meses.map((g) => (
            <section key={g.mes} data-mes={g.mes} className="border-b border-surface-border last:border-b-0">
              <h2 className="flex flex-wrap items-baseline justify-between gap-2 bg-surface-alt/60 px-4 py-2.5">
                <span className="section-title">{rotuloMes(g.mes)}</span>
                <span className="text-sm text-ink-muted tabular-nums">{plural(g.quantidade, "retorno", "retornos")}{g.valor > 0 ? ` · ${formatarMoeda(g.valor)}` : ""}</span>
              </h2>
              {/* Larguras fixas: as colunas ficam alinhadas de um mês para o outro */}
              <table className="hidden md:table w-full table-fixed text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-2 font-medium w-20">Data</th>
                    <th className="px-4 py-2 font-medium">Cliente</th>
                    <th className="px-4 py-2 font-medium w-[18%]">Local</th>
                    <th className="px-4 py-2 font-medium text-right w-36">Equipamentos</th>
                    <th className="px-4 py-2 font-medium w-32">Última visita</th>
                    <th className="px-4 py-2 font-medium text-right w-36">Valor estimado</th>
                    <th className="px-4 py-2 font-medium w-40">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {g.linhas.map((l) => (
                    <tr key={l.id} className="border-t border-surface-border hover:bg-surface-alt/40" data-retorno={l.id}>
                      <td className="px-4 py-2.5 tabular-nums">{diaMes(l.dataPrevista)}</td>
                      <td className="px-4 py-2.5">
                        <Link href={hrefDa(l)} className="font-medium text-ink hover:text-acento hover:underline">{l.cliente.nome}</Link>
                        {l.servico && <span className="block text-xs text-ink-muted">{l.servico}</span>}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted">{l.local ?? "Sem local"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{l.equipamentos}</td>
                      <td className="px-4 py-2.5 tabular-nums text-ink-muted">{l.ultimaVisita ? dataBR(l.ultimaVisita) : "Sem visita"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{valor(l.valorEstimado)}</td>
                      <td className="px-4 py-2.5"><StatusPill tom={l.selo.tom} tamanho="sm">{l.selo.texto}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="md:hidden divide-y divide-surface-border">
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
      )}
      {lista.cortada && (
        <p className="text-sm text-ink-muted">Mostrando os {LIMITE_LISTA_RETORNOS} primeiros. A busca encontra os demais.</p>
      )}
    </div>
  );
}
