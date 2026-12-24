"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import type { ParamsUrl } from "@/lib/listagem";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { hrefLista } from "@/lib/relatorios-operacional/abas";
import { textoPercentual } from "@/lib/relatorios-operacional/formularios";
import type { LinhaPontuacao, PainelPontuacao } from "@/lib/relatorios-operacional/formularios-server";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { Bloco } from "./pecas";

const LUGAR = ["sm:order-2", "sm:order-1", "sm:order-3"];

export function AbaPontuacao({ painel, sp }: { painel: PainelPontuacao; sp: ParamsUrl }) {
  const { linhas } = painel;
  const href = (l: LinhaPontuacao) => hrefLista("pontuacao", sp, { lista: "pontuados", colab: l.id });
  const numero = (texto: string, l: LinhaPontuacao, rotulo: string) => (
    <Link href={href(l)} prefetch={false} aria-label={`${rotulo} de ${l.nome}: ${texto}. Abrir a lista`} className="tabular-nums text-acento hover:underline">{texto}</Link>
  );
  const celulas = (l: LinhaPontuacao) => ({
    percentual: numero(textoPercentual(l.percentual), l, "Pontuação"),
    pontos: numero(`${l.pontos.toLocaleString("pt-BR")} de ${l.maximo.toLocaleString("pt-BR")}`, l, "Pontos"),
    formularios: numero(l.formularios.toLocaleString("pt-BR"), l, "Formulários"),
  });
  if (!linhas.length) {
    return (
      <div className="card">
        {painel.temAvaliado
          ? <SemResultado periodo frase="Nenhum formulário avaliado no período." />
          : <PrimeiraVez frase="Nenhum formulário vale pontos." texto="Marque Formulário avaliado e defina os pontos das opções." />}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Bloco id="podio" titulo="Melhores pontuações" dica="Os pontos feitos sobre o máximo das perguntas respondidas. Só entram os formulários avaliados.">
        <ol className="grid grid-cols-1 sm:grid-cols-3 sm:items-end gap-2">
          {/* Como no pódio do Field: o primeiro no centro e maior. No celular e na leitura de tela, 1º, 2º e 3º */}
          {linhas.slice(0, 3).map((l, i) => (
            <li key={l.id} data-podio={l.id} className={cn("min-w-0", LUGAR[i])}>
              <Link href={href(l)} prefetch={false} className={cn("flex items-center gap-3 rounded-lg border px-3 py-3 hover:border-acento/40 hover:bg-acento-claro/30 sm:flex-col sm:gap-1 sm:text-center", i === 0 ? "border-acento/40 bg-acento-claro/30 sm:py-6" : "border-surface-border")}>
                <span className="font-display text-lg font-semibold text-ink-muted tabular-nums w-7 sm:w-auto">{l.posicao}º</span>
                <AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={i === 0 ? 64 : 44} title="" />
                <span className="min-w-0 sm:max-w-full">
                  <span className="block font-display text-xl font-semibold tabular-nums text-ink leading-tight" data-valor>{textoPercentual(l.percentual)}</span>
                  <span className="block text-sm text-ink-muted truncate">{l.nome}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </Bloco>
      <div className="card overflow-hidden" data-bloco="classificacao">
        <TabelaPro
          tela="relatorio-pontuacao"
          barra={<h2 className="text-sm font-semibold text-ink">Classificação geral</h2>}
          colunas={[
            { id: "posicao", titulo: "Posição", largura: 100, obrigatoria: true },
            { id: "nome", titulo: "Colaborador", obrigatoria: true, classe: "truncate" },
            { id: "formularios", titulo: "Formulários", largura: 140, alinhar: "direita" },
            { id: "pontos", titulo: "Pontos", largura: 160, alinhar: "direita" },
            { id: "percentual", titulo: "Pontuação", largura: 130, alinhar: "direita" },
          ]}
          linhas={linhas.map((l) => ({
            id: l.id, atributos: { "data-colaborador": l.id }, titulos: { nome: l.nome },
            celulas: {
              posicao: <span className="tabular-nums text-ink-muted">{l.posicao}º</span>,
              nome: <span className="inline-flex items-center gap-2 min-w-0"><AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={22} title="" /><span className={cn(PLANILHA.nome, "truncate")}>{l.nome}</span></span>, ...celulas(l),
            },
          }))}
          cartoes={
            <div className="p-3 grid grid-cols-1 gap-2">
              {linhas.map((l) => {
                const c = celulas(l);
                return (
                  <div key={l.id} className="card p-3" data-cartao-colaborador={l.id}>
                    <p className="flex items-center gap-2 text-sm font-medium text-ink"><span className="tabular-nums text-ink-muted">{l.posicao}º</span><AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={26} title="" /><span className="truncate flex-1">{l.nome}</span>{c.percentual}</p>
                    <p className="mt-2 flex justify-between gap-2 text-sm"><span className="text-ink-muted">Formulários {c.formularios}</span><span className="text-ink-muted">Pontos {c.pontos}</span></p>
                  </div>
                );
              })}
            </div>
          }
        />
      </div>
    </div>
  );
}
