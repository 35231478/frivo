"use client";

import Link from "next/link";
import { Dica } from "@/components/ui/dica";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { cn, formatarData } from "@/lib/utils";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import { estiloSituacao, ROTULO_SITUACAO } from "@/lib/operacao/situacao";
import { andamentoPorAndar, type HojeNaObra } from "@/lib/projetos/hoje-na-obra";
import { dataBR } from "@/lib/projetos/regras";

const AJUDA = "Reúne o que já está registrado na obra. O andamento junta as etapas com o mesmo andar no nome, pelo peso. O material é o que falta comprar para as etapas dos próximos 7 dias. O impedimento sai do quadro quando a visita é retomada.";
const quantidade = (n: number, un: string) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`.trim();

/** Um dos quatro blocos do quadro; `onAbrir` leva à aba de onde o dado vem */
function Bloco({ id, titulo, total, abrir, children }: { id: string; titulo: string; total?: number; abrir?: { rotulo: string; onClick: () => void }; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-hoje-bloco={id}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-ink-muted">{titulo}{total ? <span className="ml-1 tabular-nums text-ink" data-total>{total}</span> : null}</h3>
        {abrir && <button type="button" onClick={abrir.onClick} className="shrink-0 text-xs text-acento hover:underline" data-hoje-abrir={id}>{abrir.rotulo}</button>}
      </div>
      <div className="max-h-[30rem] min-w-0 overflow-y-auto">{children}</div>
    </div>
  );
}

/** HOJE NA OBRA, no Resumo: andamento por andar, equipe do dia, material que falta e impedimento aberto */
export function HojeNaObraCartao({ hoje, dados, etapas, irPara, className }: {
  hoje: string; dados: HojeNaObra; etapas: { id: string; nome: string; peso: number; avanco: number }[]; irPara: (aba: string) => void; className?: string;
}) {
  const andamento = andamentoPorAndar(etapas);
  const { visitas, materiais, impedimentos } = dados;
  return (
    <section className={cn("card p-4 space-y-3", className)} data-hoje-na-obra>
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        Hoje na obra <span className="font-normal tabular-nums text-ink-muted">{dataBR(hoje)}</span> <Dica texto={AJUDA} rotulo="Hoje na obra" lado="direita" />
      </h2>
      <div className={cn("grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2", materiais ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <Bloco id="andamento" titulo={andamento.porAndar ? "Andamento por andar" : "Andamento por etapa"} abrir={{ rotulo: "Ver etapas", onClick: () => irPara("etapas") }}>
          {andamento.linhas.length ? (
            <ul className="space-y-2">
              {andamento.linhas.map((l) => (
                <li key={l.chave} className="min-w-0" data-andamento={l.chave}>
                  <span className="flex items-baseline justify-between gap-2 text-sm text-ink">
                    <span className="truncate" title={l.nome}>{l.nome}</span>
                    {l.etapas > 1 && <span className="shrink-0 text-[11px] tabular-nums text-ink-muted" title="Etapas concluídas">{l.concluidas}/{l.etapas}</span>}
                  </span>
                  <BarraAvanco percentual={l.avanco} compacta />
                </li>
              ))}
            </ul>
          ) : <PrimeiraVez compacto frase="Nenhuma etapa." />}
        </Bloco>

        <Bloco id="equipe" titulo="Equipe do dia" total={visitas.length} abrir={{ rotulo: "Ver OS", onClick: () => irPara("os") }}>
          {visitas.length ? (
            <ul className="space-y-2.5">
              {visitas.map((v) => (
                <li key={v.id} className="min-w-0 text-sm" data-hoje-visita={v.id}>
                  <span className="flex items-center gap-2">
                    <Link href={`/ordens/${v.osId}`} className="shrink-0 font-semibold tabular-nums text-acento hover:underline">{v.numero}</Link>
                    {v.hora && <span className="shrink-0 tabular-nums text-ink-muted">{v.hora}</span>}
                    <span className="ml-auto shrink-0 rounded px-1.5 text-[11px] leading-5" style={estiloSituacao(v.situacao)} data-situacao={v.situacao}>{ROTULO_SITUACAO[v.situacao]}</span>
                  </span>
                  <span className="block truncate text-ink" title={v.etapa ?? undefined}>{v.etapa ?? "Sem etapa"}</span>
                  <span className="block break-words text-xs text-ink-muted" data-hoje-quem>
                    {[v.equipe, v.pessoas.join(", ")].filter(Boolean).join(": ") || "Sem colaborador"}
                  </span>
                </li>
              ))}
            </ul>
          ) : <PrimeiraVez compacto frase="Nenhuma visita hoje." />}
        </Bloco>

        {materiais && (
          <Bloco id="material" titulo="Material que falta" total={materiais.length} abrir={{ rotulo: "Ver materiais", onClick: () => irPara("materiais") }}>
            {materiais.length ? (
              <ul className="space-y-2">
                {materiais.map((m) => (
                  <li key={m.produtoId} className="min-w-0 text-sm" data-hoje-material={m.produtoId}>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-ink" title={m.descricao}>{m.descricao}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-atencao-texto">{quantidade(m.quantidade, m.unidade)}</span>
                    </span>
                    {m.etapa && <span className="block truncate text-xs text-ink-muted" title={m.etapa}>{m.etapa}</span>}
                  </li>
                ))}
              </ul>
            ) : <PrimeiraVez compacto frase="Nada a comprar em 7 dias." />}
          </Bloco>
        )}

        <Bloco id="impedimento" titulo="Impedimento aberto" total={impedimentos.length} abrir={{ rotulo: "Ver diário", onClick: () => irPara("diario") }}>
          {impedimentos.length ? (
            <ul className="space-y-2.5">
              {impedimentos.map((i) => (
                <li key={i.id} className="min-w-0 text-sm" data-hoje-impedimento={i.id}>
                  <span className="flex items-center gap-2">
                    <Link href={`/ordens/${i.osId}`} className="shrink-0 font-semibold tabular-nums text-acento hover:underline">{i.numero}</Link>
                    <span className="shrink-0 text-xs tabular-nums text-ink-muted">desde {formatarData(i.desde, "dd/MM HH:mm")}</span>
                  </span>
                  <span className="block break-words font-medium text-atrasado-texto">{i.motivo}</span>
                  {(i.observacao || i.etapa) && <span className="block break-words text-xs text-ink-muted">{[i.etapa, i.observacao].filter(Boolean).join(" · ")}</span>}
                </li>
              ))}
            </ul>
          ) : <PrimeiraVez compacto frase="Nenhum impedimento." />}
        </Bloco>
      </div>
    </section>
  );
}
