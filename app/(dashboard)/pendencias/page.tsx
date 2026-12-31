import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ChevronDown, ChevronRight } from "lucide-react";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { escopoDoSino } from "@/lib/alertas/sino";
import { contarSino } from "@/lib/alertas/sino-server";
import { escopoDoItem, type IdPendencia } from "@/lib/alertas/pendencias";
import { resumoPendencias, textoDoTotal } from "@/lib/alertas/resumo";
import { avisosLidos } from "@/lib/alertas/lidos";
import { lidosDoUsuario } from "@/lib/alertas/lidos-server";
import { chaveHojeBR } from "@/lib/fuso";
import { SO_NO_SINO, rotuloDoAlerta } from "@/lib/alertas/dispensados";
import { dispensadosDoUsuario } from "@/lib/alertas/dispensados-server";
import { ListaLocaisFora } from "@/components/contratos/locais-fora";
import { locaisFora } from "@/lib/contratos/locais-fora-server";
import { DispensarAlerta } from "@/components/alertas/dispensar-alerta";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { Card, CardTitulo } from "@/components/ui/card";
import { Dica } from "@/components/ui/dica";
import { COR_TOM, ICONE_PENDENCIA } from "@/components/alertas/icones-pendencia";
import { cn } from "@/lib/utils";
import { DICA_LOCAIS_FORA } from "@/lib/contratos/locais";
import { AbasDaTela, type AbaDaTela } from "@/components/layout/abas-da-tela";
import type { Permissoes } from "@/lib/permissoes";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";

import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Pendências" };

const AJUDA = "O que precisa de ação hoje, por área, conforme o perfil. As contas do dia entram no total.";

/** Painel de pendências do escritório: o que precisa de ação hoje (lib/alertas/pendencias). */
export default async function PendenciasPage() {
  const session = await exigirSessao();
  const u = session.user;
  const escopoTecnico = escopoDaSessao(session);
  const escopo = escopoDoSino({ permissoes: u.permissoes, role: u.role, restrito: escopoTecnico.restrito, somenteLeitura: emSomenteLeitura(u) });
  const hoje = chaveHojeBR();
  const [contagem, guardados, lidos] = await Promise.all([
    contarSino({ empresaId: u.empresaId, usuarioId: u.id!, escopo, filtroTecnico: filtroEscopo(escopoTecnico), quem: u, painel: true }),
    dispensadosDoUsuario(u.id!),
    lidosDoUsuario(u.id!, hoje),
  ]);
  // O mesmo total do sino e da aba Pendências (lib/alertas/resumo): sem os dispensados e sem o lido hoje
  const { areas, outros, total, lidosHoje } = resumoPendencias(contagem, escopo, guardados, avisosLidos(contagem, lidos, hoje));
  // Locais com plano fora do contrato: a lista e o Incluir os locais ficam aqui, sem abrir contrato por contrato
  const comLocalFora = areas.some((a) => a.itens.some((i) => i.id === "locaisForaDoContrato")) ? await locaisFora(u.empresaId) : [];
  // Só o que a pessoa ainda pode ver volta pela lista de dispensados
  const dispensados = guardados.filter((id) => id in SO_NO_SINO || escopo[escopoDoItem(id as IdPendencia)]);
  // Junção de 16/12: a aba Pendências técnicas só para quem entra em /ocorrencias (trata algum tipo, painel ligado)
  const veTecnicas = tiposQuePodeTratar(u.permissoes as Permissoes, u.role).length > 0 && (await ocorrenciasLigadas(u.empresaId));
  const abas: AbaDaTela[] = [{ href: "/pendencias", label: "Pendências" }, ...(veTecnicas ? [{ href: "/ocorrencias", label: "Pendências técnicas" }] : [])];

  return (
    <div className="space-y-5" data-pendencias>
      <AbasDaTela abas={abas} />
      <div>
        <h1 className="page-title flex items-center gap-1.5">Pendências de hoje <Dica texto={AJUDA} rotulo="Pendências de hoje" lado="direita" /></h1>
        <p className="page-subtitle" data-pendencias-total={total}>
          {total === 0 ? "Nada esperando ação." : total === 1 ? "1 item esperando ação." : `${textoDoTotal(total)} itens esperando ação.`}
          {lidosHoje > 0 && ` ${textoDoTotal(lidosHoje)} ${lidosHoje === 1 ? "lido" : "lidos"} hoje no sino.`}
        </p>
      </div>

      {areas.length === 0 ? (
        <Card data-pendencias-vazio><PrimeiraVez icone={CheckCircle2} frase="Nenhuma pendência hoje." /></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
          {areas.map((a) => (
            <Card key={a.area} as="section" padded={false} data-area={a.area} aria-label={a.rotulo}>
              <CardTitulo className="px-5 pt-5 mb-2">{a.rotulo}</CardTitulo>
              <ul className="divide-y divide-surface-border">
                {a.itens.map((i) => {
                  const Icone = ICONE_PENDENCIA[i.icone];
                  if (i.id === "locaisForaDoContrato") return (
                    <li key={i.id} id="locais-fora" className="scroll-mt-24 pb-4" data-pendencia={i.id}>
                      <div className="flex items-center pr-2">
                        <div className="flex flex-1 min-w-0 items-center gap-3 pl-5 pr-2 py-3.5 min-h-[52px]">
                          <Icone className={cn("w-5 h-5 shrink-0", COR_TOM[i.tom])} aria-hidden />
                          <span className="flex flex-1 min-w-0 items-center gap-1.5 text-sm font-medium text-ink">{i.rotulo} <Dica rotulo="Local fora do contrato" texto={DICA_LOCAIS_FORA} /></span>
                          <span className="font-display text-lg font-semibold tabular-nums text-ink">{i.valor}</span>
                        </div>
                        <DispensarAlerta id={i.id} rotulo={i.rotulo} />
                      </div>
                      <div className="pl-5 pr-5 sm:pl-[3.25rem]"><ListaLocaisFora contratos={comLocalFora} comCliente /></div>
                    </li>
                  );
                  return (
                    <li key={i.id} className="flex items-center pr-2">
                      <Link href={i.href} data-pendencia={i.id} data-lido={i.lido || undefined} title={i.lido ? "Lido hoje no sino, fora do total" : undefined}
                        className={cn("flex flex-1 min-w-0 items-center gap-3 pl-5 pr-2 py-3.5 min-h-[52px] hover:bg-surface-alt transition-colors", i.lido && "opacity-60")}>
                        <Icone className={cn("w-5 h-5 shrink-0", COR_TOM[i.tom])} aria-hidden />
                        <span className="flex-1 min-w-0 text-sm font-medium text-ink">{i.rotulo}</span>
                        {/* O detalhe (nome do cliente, por exemplo) não espreme o rótulo: no celular, corta com reticências */}
                        {i.detalhe && <span className="min-w-0 max-w-[40%] truncate text-sm text-ink-muted tabular-nums" title={i.detalhe} data-pendencia-detalhe>{i.detalhe}</span>}
                        <span className="font-display text-lg font-semibold tabular-nums text-ink">{i.valor}</span>
                        <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                      </Link>
                      <DispensarAlerta id={i.id} rotulo={i.rotulo} />
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {outros.length > 0 && (
        <Recolhido titulo="Outros alertas" n={outros.length} marca="outros">
          {outros.map((a) => (
            <li key={a.id} className="flex items-center pr-2">
              <Link href={a.href} data-outro-alerta={a.id} className="flex flex-1 min-w-0 items-center gap-3 pl-5 pr-2 py-3 min-h-[52px] hover:bg-surface-alt transition-colors">
                <span className="flex-1 min-w-0 text-sm font-medium text-ink">{a.rotulo}</span>
                <span className="font-display text-lg font-semibold tabular-nums text-ink">{a.valor}</span>
                <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
              </Link>
              <DispensarAlerta id={a.id} rotulo={a.rotulo} />
            </li>
          ))}
        </Recolhido>
      )}
      {dispensados.length > 0 && (
        <Recolhido titulo="Dispensados" n={dispensados.length} marca="dispensados">
          {dispensados.map((id) => (
            <li key={id} className="flex items-center gap-3 pl-5 pr-3 min-h-[52px]" data-alerta-dispensado={id}>
              <span className="flex-1 min-w-0 text-sm text-ink-muted">{rotuloDoAlerta(id)}</span>
              <DispensarAlerta id={id} rotulo={rotuloDoAlerta(id)} dispensado />
            </li>
          ))}
        </Recolhido>
      )}
    </div>
  );
}

/** Uma lista recolhida no fim da tela, com a quantidade no título */
function Recolhido({ titulo, n, marca, children }: { titulo: string; n: number; marca: string; children: React.ReactNode }) {
  return (
    <details className="group" data-recolhido={marca}>
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronDown className="w-4 h-4 -rotate-90 transition-transform group-open:rotate-0" aria-hidden /> {titulo} ({n})
      </summary>
      <Card padded={false} className="mt-2 lg:max-w-[calc(50%-0.625rem)]"><ul className="divide-y divide-surface-border">{children}</ul></Card>
    </details>
  );
}
