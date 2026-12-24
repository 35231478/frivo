"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import type { ParamsUrl } from "@/lib/listagem";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { avaliacoesTexto } from "@/lib/clientes/satisfacao";
import { hrefLista, textoHorasMin, textoMedia } from "@/lib/relatorios-operacional/abas";
import type { LinhaColaborador, PainelColaboradores } from "@/lib/relatorios-operacional/servidor";
import { Bloco, Estrelas } from "./pecas";
import { SemResultado } from "@/components/ui/sem-dado";

type Campo = "nome" | "media" | "avaliacoes" | "atividades" | "ordens" | "horas";

function Destaque({ id, titulo, dica, l, valor, extra, href }: { id: string; titulo: string; dica: string; l: LinhaColaborador | null; valor: string; extra?: ReactNode; href?: string }) {
  return (
    <Bloco id={id} titulo={titulo} dica={dica} href={l ? href : undefined}>
      {l && href ? (
        <Link href={href} prefetch={false} className="flex items-center gap-3 -mx-1.5 px-1.5 py-1 rounded-lg hover:bg-surface-alt" data-destaque={l.id}>
          <AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={44} title="" />
          <span className="min-w-0">
            <span className="block font-display text-xl font-semibold tabular-nums text-ink leading-tight" data-valor>{valor}</span>
            {extra}
            <span className="block text-sm text-ink-muted truncate">{l.nome}</span>
          </span>
        </Link>
      ) : <SemResultado compacto periodo frase="Nenhum dado no período." />}
    </Bloco>
  );
}

export function AbaColaboradores({ painel, sp }: { painel: PainelColaboradores; sp: ParamsUrl }) {
  const [ordem, setOrdem] = useState<{ campo: Campo; dir: "asc" | "desc" }>({ campo: "atividades", dir: "desc" });
  const linhas = useMemo(() => {
    const s = ordem.dir === "asc" ? 1 : -1;
    const { campo } = ordem;
    // Sem avaliação fica no fim nos dois sentidos
    return [...painel.linhas].sort((a, b) => {
      if (campo === "nome") return s * a.nome.localeCompare(b.nome, "pt-BR");
      const [x, y] = [a[campo], b[campo]];
      if (x === null || y === null) return x === y ? a.nome.localeCompare(b.nome, "pt-BR") : x === null ? 1 : -1;
      return s * (x - y) || a.nome.localeCompare(b.nome, "pt-BR");
    });
  }, [painel.linhas, ordem]);
  const avaliacoesDe = (l: LinhaColaborador) => hrefLista("colaboradores", sp, { lista: "avaliacoes", colab: l.id });
  const atividadesDe = (l: LinhaColaborador) => hrefLista("colaboradores", sp, { lista: "concluidas", colab: l.id });
  const ordensDe = (l: LinhaColaborador) => hrefLista("colaboradores", sp, { lista: "os-atendidas", colab: l.id });
  const numero = (texto: string, href: string | null, rotulo: string) => (href
    ? <Link href={href} prefetch={false} aria-label={`${rotulo}: ${texto}. Abrir a lista`} className="tabular-nums text-acento hover:underline">{texto}</Link>
    : <span className={cn("tabular-nums", PLANILHA.apagado)}>{texto}</span>);
  const celulas = (l: LinhaColaborador) => ({
    media: numero(textoMedia(l.media), l.avaliacoes ? avaliacoesDe(l) : null, `Média de ${l.nome}`),
    avaliacoes: numero(l.avaliacoes.toLocaleString("pt-BR"), l.avaliacoes ? avaliacoesDe(l) : null, `Avaliações de ${l.nome}`),
    atividades: numero(l.atividades.toLocaleString("pt-BR"), l.atividades ? atividadesDe(l) : null, `Atividades de ${l.nome}`),
    ordens: numero(l.ordens.toLocaleString("pt-BR"), l.ordens ? ordensDe(l) : null, `OS atendidas por ${l.nome}`),
    horas: numero(textoHorasMin(l.horas), l.atividades ? atividadesDe(l) : null, `Tempo de ${l.nome}`),
  });
  const { melhorAvaliado: m, maisAtividades: a, maisTempo: t } = painel;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Destaque id="melhor-avaliado" titulo="Melhor avaliado" dica="A maior média no período. No empate, quem tem mais avaliações." l={m} valor={textoMedia(m?.media ?? null)}
          extra={m && <span className="flex items-center gap-1.5 text-xs text-ink-muted"><Estrelas media={m.media} tamanho="w-3.5 h-3.5" />{avaliacoesTexto(m.avaliacoes)}</span>} href={m ? avaliacoesDe(m) : undefined} />
        <Destaque id="mais-atividades" titulo="Mais atividades concluídas" dica="Conta para cada colaborador que estava na atividade." l={a} valor={(a?.atividades ?? 0).toLocaleString("pt-BR")} href={a ? atividadesDe(a) : undefined} />
        <Destaque id="mais-tempo" titulo="Mais tempo em atividades" dica="Sem as pausas e o deslocamento. OS ao mesmo tempo não contam em dobro." l={t} valor={textoHorasMin(t?.horas ?? 0)} href={t ? atividadesDe(t) : undefined} />
      </div>
      <div className="card overflow-hidden" data-bloco="tabela-colaboradores">
        {linhas.length === 0 ? <SemResultado periodo frase="Nenhum dado no período." /> : (
          <TabelaPro
            tela="relatorio-colaboradores"
            barra={<span className="text-sm text-ink-muted">{linhas.length === 1 ? "1 colaborador" : `${linhas.length} colaboradores`}</span>}
            ordenacao={{ ativa: ordem.campo, dir: ordem.dir, onOrdenar: (c) => setOrdem((o) => ({ campo: c as Campo, dir: o.campo === c ? (o.dir === "asc" ? "desc" : "asc") : c === "nome" ? "asc" : "desc" })) }}
            colunas={[
              { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, classe: "truncate" },
              { id: "media", titulo: "Média de avaliação", largura: 180, alinhar: "direita", ordenar: "media" },
              { id: "avaliacoes", titulo: "Avaliações", largura: 120, alinhar: "direita", ordenar: "avaliacoes" },
              { id: "atividades", titulo: "Atividades concluídas", largura: 200, alinhar: "direita", ordenar: "atividades" },
              { id: "ordens", titulo: "OS atendidas", largura: 140, alinhar: "direita", ordenar: "ordens" },
              { id: "horas", titulo: "Tempo das atividades", largura: 190, alinhar: "direita", ordenar: "horas" },
            ]}
            linhas={linhas.map((l) => ({
              id: l.id, atributos: { "data-colaborador": l.id }, titulos: { nome: l.nome },
              celulas: { nome: <span className="inline-flex items-center gap-2 min-w-0"><AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={22} title="" /><span className={cn(PLANILHA.nome, "truncate")}>{l.nome}</span></span>, ...celulas(l) },
            }))}
            cartoes={
              <div className="p-3 grid grid-cols-1 gap-2">
                {linhas.map((l) => {
                  const c = celulas(l);
                  return (
                    <div key={l.id} className="card p-3" data-cartao-colaborador={l.id}>
                      <p className="flex items-center gap-2 text-sm font-medium text-ink"><AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={26} title="" /><span className="truncate">{l.nome}</span></p>
                      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        {([["Média", c.media], ["Avaliações", c.avaliacoes], ["Atividades", c.atividades], ["OS", c.ordens], ["Tempo", c.horas]] as const).map(([r, v]) => (
                          <div key={r} className="flex justify-between gap-2"><dt className="text-ink-muted">{r}</dt><dd>{v}</dd></div>
                        ))}
                      </dl>
                    </div>
                  );
                })}
              </div>
            }
          />
        )}
      </div>
    </div>
  );
}
