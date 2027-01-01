"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronRight, Download, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { ImportarLancamentos } from "@/components/importacao/importar-lancamentos";
import { ImportacoesLotes } from "@/components/implantacao/importacoes-lotes";
import { ImportarEtiquetasEquipamentos, ImportarFotosEquipamentos } from "@/components/implantacao/importar-fotos-equipamentos";
import { ENTIDADE_ETIQUETAS } from "@/lib/importacao/etiquetas-equipamentos-regras";
import { ENTIDADE_FOTOS } from "@/lib/importacao/fotos-equipamentos-regras";
import { LOTE_LANCAMENTOS } from "@/lib/importacao/lotes-regras";
import { hrefSecaoConfig, itemConfig } from "@/lib/navegacao/configuracoes";
import { familiaDe, IMPORTACOES, MODULO_DA_IMPORTACAO, PERMISSOES_IMPORTACAO, type EntidadeImportacao } from "@/lib/importacao/entidades";
import type { LoteLista } from "@/lib/importacao/lotes";
import type { Etapa, EtapaId, ItemEtapa, Progresso } from "@/lib/implantacao/etapas";

const titulo = (e: EntidadeImportacao) => IMPORTACOES[e].plural[0].toUpperCase() + IMPORTACOES[e].plural.slice(1);
const temValor = (it: ItemEtapa) => (typeof it.valor === "boolean" ? it.valor : it.valor > 0);
const valorDoItem = (it: ItemEtapa) => it.texto ?? (typeof it.valor === "boolean" ? (it.valor ? "ok" : "falta") : it.valor.toLocaleString("pt-BR"));
/** O link da ação principal com cara de botão (o da próxima etapa em destaque) */
const botaoLink = (destaque: boolean) => cn("inline-flex items-center justify-center gap-2 rounded-lg font-semibold px-4 py-2.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2",
  destaque ? "bg-acento text-white hover:bg-acento-hover" : "bg-white text-ink border border-surface-border hover:bg-surface-page");
const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** As planilhas que completam os equipamentos (fotos e etiquetas), pela etapa: a "entidade" do lote */
const complementoDe = (e: Etapa) => (e.planilhaFotos ? [ENTIDADE_FOTOS] : e.planilhaEtiquetas ? [ENTIDADE_ETIQUETAS] : []) as string[];
/** A planilha única de contas: os lotes dela e os das planilhas de um lado só, já importadas */
const lotesDeContas = (e: Etapa): string[] => (e.planilhaLancamentos ? [LOTE_LANCAMENTOS, "receitas", "despesas"] : []);
const RECEITAS_E_DESPESAS = "Importar receitas e despesas";

/** O rótulo da contagem no singular ("1 usuário com acesso") */
const UM: Record<string, string> = {
  "Usuários com acesso": "usuário com acesso", Clientes: "cliente", Locais: "local", Contatos: "contato", Equipamentos: "equipamento",
  "Equipamentos com foto": "equipamento com foto", "Equipamentos com etiqueta": "equipamento com etiqueta", "Produtos que controlam estoque": "produto que controla estoque", "Colaboradores ativos": "colaborador ativo",
  "Veículos": "veículo", Contratos: "contrato", "Planos PMOC": "plano PMOC", "Serviços": "serviço", "Contas financeiras": "conta financeira",
  "Ordens de serviço": "ordem de serviço", "Tipos de OS": "tipo de OS",
  "Contas com saldo inicial": "conta com saldo inicial", Categorias: "categoria", "Centros de custo": "centro de custo", Fornecedores: "fornecedor",
  "Contas a receber": "conta a receber", "Contas a pagar": "conta a pagar", "Com saldo lançado": "com saldo lançado", "Com acesso ao app": "com acesso ao app",
};

/** A situação da etapa numa linha: o que falta (se falta) ou as contagens. */
function situacao(e: Etapa): string {
  if (e.dispensada) return "Não se aplica / fazer depois";
  if (e.opcional && !e.feita) return e.descricao;
  const contagens = e.itens.filter((it) => !it.texto);
  const faltam = contagens.filter((it) => !temValor(it));
  if (!e.feita && faltam.length > 0 && faltam.length < contagens.length) return `Falta: ${faltam.map((it) => minuscula(it.rotulo)).join(", ")}`;
  if (!e.feita) return e.descricao;
  return contagens.filter(temValor).map((it) => (typeof it.valor === "number" ? `${it.valor.toLocaleString("pt-BR")} ${(it.valor === 1 && UM[it.rotulo]) || minuscula(it.rotulo)}` : it.rotulo)).join(" · ");
}

type Acao =
  | { tipo: "importar"; entidade: EntidadeImportacao; rotulo: string }
  | { tipo: "lancamentos" }
  | { tipo: "fotos" }
  | { tipo: "etiquetas" }
  | { tipo: "secao"; secao: string; rotulo: string }
  | { tipo: "novo"; href: string; rotulo: string }
  | { tipo: "lista"; href: string };

/** A nota da etapa numa linha: a primeira frase à vista e o resto na ⓘ */
function NotaDaEtapa({ nota, etapa }: { nota: string; etapa: string }) {
  const [linha, ...resto] = nota.split(/(?<=\.)\s+(?=\p{Lu})/u);
  return (
    <p className="text-xs text-ink-muted" data-etapa-nota>
      {linha}{resto.length > 0 && <Dica texto={resto.join(" ")} rotulo={etapa} className="ml-1 align-middle" />}
    </p>
  );
}

/**
 * Implantação: o passo a passo, uma linha por etapa — a situação contada no servidor e UMA ação principal (importar a
 * planilha, abrir a configuração que falta ou a lista). O detalhe (o que já existe, as outras planilhas, os modelos,
 * "Não se aplica / fazer depois" e as importações com o desfazer) fica ao abrir a etapa; a próxima já vem aberta.
 * Só aparecem planilhas que a pessoa pode importar e cujo módulo está ligado. A tela recarrega ao FECHAR a janela da
 * importação: antes disso, a etapa feita tiraria o botão do lugar e a janela com o resultado (avisos, desfazer) junto.
 * Etapa nova: uma definição em lib/implantacao/etapas (esta tela não muda).
 */
export function PainelImplantacao({ etapas, progresso, lotes }: { etapas: Etapa[]; progresso: Progresso; lotes?: LoteLista[] }) {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const roteador = useRouter();
  const podeMarcar = pode("configuracoes", "gerenciar");
  const [salvando, setSalvando] = useState<EtapaId | null>(null);
  const [erro, setErro] = useState("");
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set(progresso.proxima ? [progresso.proxima.id] : []));
  const alternar = (id: string) => setAbertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function marcar(etapa: EtapaId, dispensada: boolean) {
    setSalvando(etapa); setErro("");
    try {
      const r = await fetch("/api/implantacao/etapas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etapa, dispensada }) });
      if (!r.ok) throw new Error();
      roteador.refresh();
    } catch {
      setErro("Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvando(null);
    }
  }
  const nDepois = etapas.filter((e) => e.dispensada).length;
  const podeImportar = (e: EntidadeImportacao) =>
    (!PERMISSOES_IMPORTACAO[e].criar || PERMISSOES_IMPORTACAO[e].criar!.some(([m, a]) => pode(m, a))) && (!MODULO_DA_IMPORTACAO[e] || modulos.tem(MODULO_DA_IMPORTACAO[e]!));
  // As importações de entidades sem etapa na tela (ex.: módulo desligado depois) continuam acessíveis no fim
  const daTela = new Set(etapas.flatMap((e) => [...(e.importacoes as string[]), ...complementoDe(e), ...lotesDeContas(e)]));
  // "Fotos dos equipamentos": prender foto é editar o equipamento (o servidor confere de novo)
  const podeFotos = pode("equipamentos", "editar") && modulos.tem("equipamentos");
  const podeEtiquetas = podeFotos && modulos.tem("qrcodes");
  const outrosLotes = (lotes ?? []).filter((l) => !daTela.has(l.entidade));

  return (
    <div className="space-y-4" data-implantacao>
      <section className="card-padded space-y-2" data-implantacao-progresso={progresso.pct}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-ink">
            {progresso.completa ? "Implantação concluída" : `${progresso.feitas} de ${progresso.total} etapas`}
            {nDepois > 0 && <span className="font-normal text-ink-muted" data-n-depois={nDepois}> · {nDepois} para depois</span>}
          </p>
          <p className="text-sm font-bold tabular-nums text-primary-700">{progresso.pct}%</p>
        </div>
        <div className="h-1.5 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progresso.pct} aria-label="Progresso da implantação">
          <div className={cn("h-full rounded-full transition-all", progresso.completa ? "bg-success-600" : "bg-primary-500")} style={{ width: `${progresso.pct}%` }} />
        </div>
        <p className="text-xs text-ink-muted">
          {progresso.completa
            ? "Tudo no lugar; o destaque no painel saiu. As planilhas continuam aqui."
            : <>Próxima etapa: <strong className="text-ink">{progresso.proxima?.titulo}</strong></>}
        </p>
        {erro && <p className="text-xs text-atrasado" role="alert">{erro}</p>}
      </section>

      <ol className="bg-white rounded-card border border-surface-border shadow-card divide-y divide-surface-border overflow-hidden" data-lista-etapas>
        {etapas.map((e) => {
          // Quem lança só um dos lados também entra: a linha do outro fica de fora, com o motivo
          const lancamentos = e.planilhaLancamentos && (podeImportar("receitas") || podeImportar("despesas"));
          const principais = e.importacoes.filter((x, i) => i === 0 || !familiaDe(e.importacoes[0]).includes(x));
          const botoes = principais.filter(podeImportar);
          const modelos = e.importacoes.filter(podeImportar);
          const rotuloImportar = (x: EntidadeImportacao) => (botoes.length > 1 || principais.length > 1 ? `Importar ${IMPORTACOES[x].plural}` : "Importar planilha");
          const proxima = progresso.proxima?.id === e.id;
          const aberta = abertas.has(e.id);
          // A ação principal (só na etapa que falta): a 1ª planilha; sem planilha, o que falta configurar; senão a lista
          const faltaSecao = e.itens.find((it) => it.secao && !temValor(it));
          const fotos = e.planilhaFotos && podeFotos;
          const etiquetas = e.planilhaEtiquetas && podeEtiquetas;
          const complemento = fotos ? "fotos" : etiquetas ? "etiquetas" : null;
          const acao: Acao | null = e.feita || e.dispensada ? null
            : complemento ? { tipo: complemento }
            : botoes[0] ? { tipo: "importar", entidade: botoes[0], rotulo: rotuloImportar(botoes[0]) }
            : lancamentos ? { tipo: "lancamentos" }
            : faltaSecao?.secao ? { tipo: "secao", secao: faltaSecao.secao, rotulo: `Abrir ${minuscula(itemConfig(faltaSecao.secao)?.label ?? faltaSecao.rotulo)}` }
            : e.novo ? { tipo: "novo", ...e.novo }
            : e.href ? { tipo: "lista", href: e.href } : null;
          const outrosBotoes = acao?.tipo === "importar" ? botoes.slice(1) : botoes;
          const lotesDaEtapa = (lotes ?? []).filter((l) => (e.importacoes as string[]).includes(l.entidade) || complementoDe(e).includes(l.entidade) || lotesDeContas(e).includes(l.entidade));
          return (
            <li key={e.id} className={cn(proxima && "bg-primary-50/30")}
              data-etapa={e.id} data-etapa-feita={e.feita ? "sim" : e.dispensada ? "depois" : "nao"}>
              {/* Uma ação só: no desktop à direita da etapa; no celular, quebra para baixo do título */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className={cn("order-1 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                  e.feita ? "bg-success-50 text-success-700 border border-success-200"
                    : proxima ? "bg-acento text-white" : "bg-surface-alt text-ink-muted border border-surface-border")} aria-hidden>
                  {e.feita ? <Check className="w-4 h-4" /> : e.dispensada ? <Minus className="w-4 h-4" /> : e.numero ?? <Plus className="w-4 h-4" />}
                </span>
                <button type="button" onClick={() => alternar(e.id)} aria-expanded={aberta} aria-controls={`etapa-${e.id}`}
                  className="order-2 min-w-0 flex-1 text-left group" title={`${e.titulo}: ${situacao(e)}`} data-abrir-etapa={e.id}>
                  <span className="block text-sm font-semibold text-ink group-hover:text-primary-700">
                    {e.titulo}
                    {e.opcional && <span className="ml-2 rounded-full border border-surface-border bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-ink-muted align-middle" data-etapa-opcional>Opcional</span>}
                    <span className="sr-only">{e.feita ? " (feita)" : e.dispensada ? " (não se aplica / para depois)" : e.opcional ? " (opcional: não conta no progresso)" : " (a fazer)"}</span>
                  </span>
                  <span className="block text-xs text-ink-muted truncate" data-situacao-etapa>{situacao(e)}</span>
                </button>
                {acao && (
                  <span className="order-4 basis-full pl-10 sm:order-3 sm:basis-auto sm:pl-0 shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1" data-acao-principal={acao.tipo}>
                    {/* Quem não tem planilha cadastra o primeiro pela tela */}
                    {acao.tipo === "importar" && e.novo && (
                      <Link href={e.novo.href} className="order-last sm:order-first text-sm font-medium text-primary-700 hover:underline" data-novo-pela-tela={e.id}>{e.novo.rotulo}</Link>
                    )}
                    {acao.tipo === "fotos" ? <ImportarFotosEquipamentos rotulo="Importar fotos" />
                      : acao.tipo === "etiquetas" ? <ImportarEtiquetasEquipamentos rotulo="Importar etiquetas" />
                      : acao.tipo === "importar" ? <ImportarPlanilha entidade={acao.entidade} rotulo={acao.rotulo} variante={proxima ? "primary" : "secondary"} atualizarAoFechar />
                      : acao.tipo === "secao" ? <Link href={hrefSecaoConfig(acao.secao)} scroll={false} className={botaoLink(proxima)}>{acao.rotulo}</Link>
                      : acao.tipo === "lancamentos" ? <ImportarLancamentos rotulo={RECEITAS_E_DESPESAS} variante={proxima ? "primary" : "secondary"} />
                      : acao.tipo === "novo" ? <Link href={acao.href} data-novo-pela-tela={e.id} className={botaoLink(proxima)}>{acao.rotulo}</Link>
                      : <Link href={acao.href} data-abrir-lista={e.id} className={botaoLink(proxima)}>Abrir a lista</Link>}
                  </span>
                )}
                <button type="button" onClick={() => alternar(e.id)} aria-label={`${aberta ? "Recolher" : "Abrir"} ${e.titulo}`} tabIndex={-1}
                  className="order-3 sm:order-4 p-1 rounded text-ink-subtle hover:text-ink shrink-0">
                  <ChevronDown className={cn("w-4 h-4 transition-transform", aberta && "rotate-180")} aria-hidden />
                </button>
              </div>

              <div id={`etapa-${e.id}`} hidden={!aberta} className="px-4 pb-4 pl-14 space-y-3" data-detalhe-etapa={e.id}>
                {e.dispensada && <p className="text-xs text-ink-muted" data-etapa-depois>Marcada como <strong>não se aplica / fazer depois</strong>: conta como concluída.</p>}
                <ul className="flex flex-wrap gap-2">
                  {e.itens.map((it) => {
                    const ok = temValor(it);
                    const conteudo = (
                      <>
                        <span className={cn("w-1.5 h-1.5 rounded-full", ok ? "bg-success-600" : "bg-ink-subtle")} aria-hidden />
                        {it.rotulo}
                        <strong className="tabular-nums">{valorDoItem(it)}</strong>
                      </>
                    );
                    return (
                      <li key={it.rotulo} data-item-etapa={it.rotulo}>
                        {it.secao ? (
                          <Link href={hrefSecaoConfig(it.secao)} scroll={false} title={`Abrir ${it.rotulo} em Configurações`} data-item-clicavel
                            className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-surface px-2.5 py-1 text-xs text-primary-700 transition-colors hover:border-primary-400 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1">
                            {conteudo}<ChevronRight className="w-3.5 h-3.5 -mr-1" aria-hidden />
                          </Link>
                        ) : <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-alt/40 px-2.5 py-1 text-xs text-ink">{conteudo}</span>}
                      </li>
                    );
                  })}
                </ul>
                {e.nota && <NotaDaEtapa nota={e.nota} etapa={e.titulo} />}
                {(outrosBotoes.length > 0 || (lancamentos && acao?.tipo !== "lancamentos") || (complemento && acao?.tipo !== complemento) || (e.href && acao?.tipo !== "lista")) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {outrosBotoes.map((x) => <ImportarPlanilha key={x} entidade={x} rotulo={rotuloImportar(x)} atualizarAoFechar />)}
                    {fotos && acao?.tipo !== "fotos" && <ImportarFotosEquipamentos rotulo="Importar mais fotos" />}
                    {etiquetas && acao?.tipo !== "etiquetas" && <ImportarEtiquetasEquipamentos rotulo="Importar mais etiquetas" />}
                    {lancamentos && acao?.tipo !== "lancamentos" && <ImportarLancamentos rotulo={RECEITAS_E_DESPESAS} variante="secondary" />}
                    {e.href && acao?.tipo !== "lista" && (
                      <Link href={e.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary-700 hover:underline px-1" data-abrir-lista={e.id}>
                        Abrir a lista <ChevronRight className="w-4 h-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                )}
                {complemento && (
                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Modelo:</span>
                    <a href={`/api/importacao/${complemento}-equipamentos/modelo?formato=xlsx`} className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline" data-modelo={complementoDe(e)[0]}>
                      <Download className="w-3.5 h-3.5" aria-hidden /> {e.titulo}
                    </a>
                  </p>
                )}
                {(modelos.length > 0 || lancamentos) && (
                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Modelo:</span>
                    {modelos.map((x) => (
                      <a key={x} href={`/api/importacao/${x}/modelo?formato=xlsx`} className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline" data-modelo={x}>
                        <Download className="w-3.5 h-3.5" aria-hidden /> {titulo(x)}
                      </a>
                    ))}
                    {lancamentos && (
                      <a href={`/api/importacao/${LOTE_LANCAMENTOS}/modelo?formato=xlsx`} className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline" data-modelo={LOTE_LANCAMENTOS}>
                        <Download className="w-3.5 h-3.5" aria-hidden /> Receitas e despesas
                      </a>
                    )}
                  </p>
                )}
                {lotesDaEtapa.length > 0 && <ImportacoesLotes lotes={lotesDaEtapa} compacto />}
                {!e.feita && !e.opcional && podeMarcar && (
                  <button type="button" onClick={() => marcar(e.id, !e.dispensada)} disabled={salvando === e.id}
                    className="text-xs font-medium text-ink-muted hover:text-ink underline-offset-2 hover:underline disabled:opacity-50"
                    data-acao={e.dispensada ? "reabrir-etapa" : "dispensar-etapa"}>
                    {e.dispensada ? "Reabrir a etapa" : "Não se aplica / fazer depois"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {outrosLotes.length > 0 && (
        <details className="card-padded" data-outros-lotes>
          <summary className="text-sm font-medium text-ink cursor-pointer">Outras importações ({outrosLotes.length})</summary>
          <div className="pt-3"><ImportacoesLotes lotes={outrosLotes} compacto /></div>
        </details>
      )}
    </div>
  );
}
