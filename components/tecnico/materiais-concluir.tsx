"use client";

/**
 * A17 — o passo "MATERIAIS" do Concluir atividade (o tipo de OS diz se é Obrigatório, Opcional ou se não aparece:
 * lib/tecnico/materiais-concluir). Três estados:
 *  - a confirmar: a lista nasce do PREVISTO (material padrão × equipamentos atendidos, cada linha ligada ao
 *    equipamento), com + e − (meio em meio nas unidades contínuas), tirar, "Do cliente" e acrescentar pela busca ou pelo
 *    leitor de código. "Confirmar o previsto" grava cada linha como material lançado (o caminho de sempre, com
 *    client_id; baixa no servidor conforme a empresa); "Não usei material" grava quem e quando;
 *  - confirmado: o material lançado, que se corrige pelo modal de sempre (toque na linha) e se acrescenta;
 *  - não usei material: quem e quando, com "Desfazer".
 * Tudo vai pela fila do aparelho (sem sinal também).
 */
import { useEffect, useMemo, useState } from "react";
import { useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { ChevronRight, Minus, Plus, ScanLine, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { BARRA_DIVIDIDA, CARTAO } from "@/components/tecnico/grade";
import { lerNumero } from "@/components/tecnico/equipamento";
import { BotaoDoCliente, EmEstoque, MateriaisDoEscritorio, ModalMaterial, saldoDoUso, useCatalogo, useQuantidadeUso } from "@/components/tecnico/materiais";
import { LeitorCodigo } from "@/components/estoque/contagem/leitor-codigo";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { arred } from "@/lib/estoque/regras";
import { usoDoProduto } from "@/lib/estoque/unidade-uso";
import {
  andarQuantidade, avisoDoEscritorio, buscarNoCatalogo, comOSeparado, estoqueDoVeiculo, produtoDoCodigo, QTD_MAX, quantidadeInicial, semOJaBaixado, textoQuantidade,
  type MaterialTela, type ProdutoCatalogo,
} from "@/lib/tecnico/materiais";
import {
  ROTULO_MODO_MATERIAIS, estadoDoPasso, modoMateriais, mostraPassoMateriais, passoDaUnidade, previstoAoConcluir, previstosQueTravam, textoSemMaterial,
  type LinhaPrevista,
} from "@/lib/tecnico/materiais-concluir";
import type { MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;
/** Uma linha do passo antes de confirmar: a prevista (ou acrescentada) com o texto da quantidade e o "Do cliente" */
export type LinhaPasso = LinhaPrevista & { texto: string; doCliente: boolean };
/** QA-64: o que o técnico pôs na lista e ainda não lançou; o Concluir grava antes de concluir */
export interface MaterialPendente { linhas: LinhaPasso[]; invalida: boolean }

const mostrarQtd = (n: number) => String(arred(n)).replace(".", ",");
const lerQtd = (v: string) => lerNumero(v) ?? Number.NaN;
const qtdOk = (n: number) => Number.isFinite(n) && n > 0 && n <= QTD_MAX;
const ACAO_BARRA = "flex-1 min-w-0 min-h-[48px] px-1.5 py-2.5 text-[15px] font-semibold text-ink whitespace-nowrap inline-flex items-center justify-center gap-1.5 active:bg-surface-alt touch-target";

/**
 * A lista inicial do passo: o previsto, com o nome de cada equipamento atendido. `planejado`: o material planejado da
 * OS (o mesmo do "O que levar"); o produto do catálogo que o previsto não traz entra como geral da atividade.
 * Dia inteiro simulado (22/12): a OS urgente tinha o gás no "O que levar" e o passo abria vazio; quem não lembrasse de
 * procurar concluía sem lançar. A TRAVA não conta o planejado (a conta é a do servidor: previstosQueTravam).
 */
export function linhasIniciais(x: ExecucaoTela, mp: MaterialPadraoRetrato | null | undefined, planejado?: readonly MaterialPrevisto[] | null): LinhaPasso[] {
  const equips = (x.equipamentos ?? []).map((e) => ({ id: e.equipamento.id, titulo: e.equipamento.titulo, feito: e.feito }));
  const previsto = previstoAoConcluir(mp, equips);
  const ja = new Set(previsto.map((l) => l.produtoId));
  const daOs: LinhaPrevista[] = (planejado ?? [])
    .filter((m): m is MaterialPrevisto & { produtoId: string } => !!m.produtoId && m.quantidade > 0 && !ja.has(m.produtoId))
    .map((m) => ({ chave: `geral|${m.produtoId}`, equipamentoId: null, equipamento: null, produtoId: m.produtoId, nome: m.descricao, unidade: m.unidade, quantidade: arred(m.quantidade) }));
  return [...previsto, ...daOs].map((l) => ({ ...l, texto: mostrarQtd(l.quantidade), doCliente: false }));
}

/**
 * QA-64: as linhas que o técnico mexeu: acrescentou, ou mudou a quantidade ou o "Do cliente" de uma prevista. O previsto
 * sem toque não conta (não é a resposta do técnico; onde ele trava, o Concluir já pede "Confirmar o previsto").
 */
export function linhasTocadas(linhas: readonly LinhaPasso[], iniciais: readonly LinhaPasso[]): LinhaPasso[] {
  const antes = new Map(iniciais.map((l) => [l.chave, l]));
  return linhas.filter((l) => {
    const a = antes.get(l.chave);
    return !a || a.texto !== l.texto || a.doCliente !== l.doCliente;
  });
}

/** O lançamento de material de sempre, um por linha (com client_id; baixa no servidor conforme a empresa) */
export const opsDeMaterial = (atividadeId: string, linhas: readonly LinhaPasso[]): NovaOperacao[] =>
  linhas.map((l) => ({
    tipo: "material" as const, atividadeId,
    dados: {
      clientId: novoClientId(), quantidade: arred(lerQtd(l.texto)), equipamentoId: l.equipamentoId, produtoId: l.produtoId,
      descricao: l.nome.slice(0, 160), unidade: l.unidade.slice(0, 12), ...(l.doCliente && { doCliente: true }),
    },
  }));

export const linhaInvalida = (l: LinhaPasso) => !qtdOk(lerQtd(l.texto));

/** QA-64: com linha acrescentada, o botão lança material; só com o previsto, confirma o previsto */
export const rotuloLancarLista = (linhas: readonly LinhaPasso[], iniciais: readonly LinhaPasso[]) => {
  const chaves = new Set(iniciais.map((l) => l.chave));
  return `${linhas.some((l) => !chaves.has(l.chave)) ? "Lançar material" : "Confirmar o previsto"} (${linhas.length})`;
};

/** Agrupado por equipamento, na ordem da lista (o geral da atividade por último) */
function porEquipamento<T extends { equipamentoId: string | null }>(linhas: readonly T[], nome: (id: string | null) => string): { id: string | null; nome: string; linhas: T[] }[] {
  const grupos: { id: string | null; nome: string; linhas: T[] }[] = [];
  for (const l of linhas) {
    const g = grupos.find((x) => x.id === l.equipamentoId);
    if (g) g.linhas.push(l); else grupos.push({ id: l.equipamentoId, nome: nome(l.equipamentoId), linhas: [l] });
  }
  return [...grupos.filter((g) => g.id !== null), ...grupos.filter((g) => g.id === null)];
}

export const chaveDosMateriais = (atividadeId: string) => `materiais-concluir:${atividadeId}`;

export function PassoMateriais({ x, mp, registrar, onPendente, planejado }: {
  x: ExecucaoTela; mp: MaterialPadraoRetrato | null | undefined; registrar: Registrar;
  /** O material planejado da OS ("O que levar"), já sem a OS dividida em visitas (quem chama decide) */
  planejado?: readonly MaterialPrevisto[] | null;
  /** QA-64: o que está na lista e ainda não foi lançado (o Concluir grava antes de concluir) */
  onPendente?: (p: MaterialPendente) => void;
}) {
  const modo = modoMateriais(x.atividade.tipoOs);
  const lancados = x.materiais ?? [];
  const estado = estadoDoPasso({ materiais: lancados.length, semMaterial: !!x.semMaterial });
  // O que o escritório separou entra na lista; o que ele já baixou nesta OS desce dela (a trava segue a do servidor)
  const [iniciais] = useState<LinhaPasso[]>(() =>
    semOJaBaixado(linhasIniciais(x, mp, planejado && comOSeparado(planejado, x.doEscritorio)), x.doEscritorio).map((l) => ({ ...l, texto: mostrarQtd(l.quantidade) })));
  const usadoNoEscritorio = !!x.doEscritorio?.some((m) => m.usado > 0);
  const [linhas, setLinhas] = useState<LinhaPasso[]>(iniciais);
  // QA-64: avisa o Concluir do que ficou na lista sem lançar (só no "a confirmar": lançado ou "Não usei" não deixa nada)
  const tocadas = mostraPassoMateriais(modo) && estado === "a-confirmar" ? linhasTocadas(linhas, iniciais) : [];
  const assinatura = JSON.stringify(tocadas.map((l) => [l.chave, l.texto, l.doCliente]));
  useEffect(() => {
    onPendente?.({ linhas: tocadas, invalida: tocadas.some(linhaInvalida) });
  }, [assinatura]); // eslint-disable-line react-hooks/exhaustive-deps
  // 24/12: a lista mexida e ainda não lançada volta se o sistema fechar o app no Concluir (lançou ou concluiu: sai)
  useRascunhoGuardado({ chave: chaveDosMateriais(x.atividade.id), campos: { linhas }, preenchido: tocadas.length > 0, restaurar: (c) => setLinhas(c.linhas) });
  const previstoInicial = useMemo(() => previstosQueTravam(x.atividade.tipoOs, linhasIniciais(x, mp).length) > 0, [x, mp]);
  const [gravando, setGravando] = useState(false);
  const [busca, setBusca] = useState(false);
  const [leitor, setLeitor] = useState(false);
  const [aberto, setAberto] = useState<MaterialTela | "novo" | null>(null);
  const catalogo = useCatalogo(mostraPassoMateriais(modo) && !x.bloqueada);
  const nomeEquip = (id: string | null) => (id ? x.equipamentos.find((e) => e.equipamento.id === id)?.equipamento.titulo ?? "Equipamento" : "Geral da OS"); // g2-20: um nome só
  if (!mostraPassoMateriais(modo)) return null;

  const invalida = linhas.some((l) => !qtdOk(lerQtd(l.texto)));
  const mudar = (chave: string, f: (l: LinhaPasso) => LinhaPasso | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? f(l) : l)).filter((l): l is LinhaPasso => !!l));

  /** Acrescenta um produto do catálogo: na lista (a confirmar) ou já lançado (confirmado) */
  async function acrescentar(p: ProdutoCatalogo) {
    if (estado === "confirmado") {
      await registrar([{ tipo: "material", atividadeId: x.atividade.id, dados: { clientId: novoClientId(), quantidade: quantidadeInicial(p.unidade, p), equipamentoId: null, produtoId: p.id, descricao: p.nome.slice(0, 160), unidade: p.unidade.slice(0, 12) } }]);
      toast("Material lançado.");
      return;
    }
    setLinhas((ls) => {
      const chave = `geral|${p.id}`;
      const ja = ls.find((l) => l.chave === chave);
      if (ja) return ls.map((l) => (l.chave === chave ? { ...l, texto: mostrarQtd(andarQuantidade(lerQtd(l.texto), l.unidade, p, 1)) } : l));
      const q = quantidadeInicial(p.unidade, p);
      return [...ls, { chave, equipamentoId: null, equipamento: null, produtoId: p.id, nome: p.nome, unidade: p.unidade, quantidade: q, texto: mostrarQtd(q), doCliente: false }];
    });
  }

  async function confirmar() {
    if (!linhas.length || invalida) return;
    setGravando(true);
    try {
      await registrar(opsDeMaterial(x.atividade.id, linhas));
      toast(linhas.length === 1 ? "Material lançado." : `${linhas.length} materiais lançados.`);
    } finally { setGravando(false); }
  }

  const semMaterial = (marcar: boolean) => registrar([{ tipo: "semMaterial", atividadeId: x.atividade.id, dados: { marcar } }]);

  return (
    <section className="space-y-2" data-passo-materiais={estado} data-modo-materiais={modo}>
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h3 className="text-base font-bold text-ink">Materiais</h3>
        {estado === "a-confirmar"
          // QA-22: no Opcional com material previsto o passo pede resposta: não diz "Opcional"
          ? <span className="text-sm text-ink-muted" data-rotulo-modo>{ROTULO_MODO_MATERIAIS[modo === "OPCIONAL" && previstoInicial ? "OBRIGATORIO" : modo]}</span>
          : <span className="text-sm font-semibold text-success-700" data-materiais-ok>Confirmado</span>}
      </div>

      <MateriaisDoEscritorio lista={x.doEscritorio} />

      {estado === "sem-material" && x.semMaterial && (
        <div className={cn(CARTAO, "flex items-center gap-3 px-3 py-2.5")} data-sem-material>
          <span className="min-w-0 flex-1 leading-snug">
            <span className="block text-base font-semibold text-ink">{usadoNoEscritorio ? "Não usei outro material" : "Não usei material"}</span>
            <span className="block text-sm text-ink-muted" data-sem-material-quem>{x.semMaterial.pendente ? `${textoSemMaterial(x.semMaterial)} no celular` : textoSemMaterial(x.semMaterial)}</span>
          </span>
          {!x.bloqueada && (
            <button type="button" onClick={() => void semMaterial(false)} data-desfazer-sem-material
              className="shrink-0 min-h-[44px] px-3 text-sm font-semibold text-primary-700 touch-target">Desfazer</button>
          )}
        </div>
      )}

      {estado === "confirmado" && (
        <ul className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")} data-materiais-lancados>
          {porEquipamento(lancados, nomeEquip).map((g) => (
            <li key={g.id ?? "geral"} data-grupo-lancado={g.id ?? "geral"}>
              <p className="px-3 pt-2 text-sm font-semibold text-ink-muted">{g.nome}</p>
              <ul>
                {g.linhas.map((m) => {
                  const pode = !x.bloqueada && m.meu;
                  return (
                    <li key={m.clientId}>
                      <button type="button" disabled={!pode} onClick={() => setAberto(m)} data-material-lancado={m.clientId}
                        className="w-full text-left px-3 py-2 min-h-[48px] flex items-center gap-3 disabled:cursor-default active:bg-surface-alt touch-target">
                        <span className="min-w-0 flex-1 leading-snug">
                          <span className="block text-base text-ink truncate">{m.descricao}</span>
                          {(m.doCliente || m.pendente) && <span className="block text-sm text-ink-muted">{[m.doCliente && "Do cliente", m.pendente && "no celular"].filter(Boolean).join(" ")}</span>}
                        </span>
                        <span className="shrink-0 text-base font-semibold text-ink tabular-nums">{textoQuantidade(m.quantidade, m.unidade, m.unidadeUso ? m : catalogo?.find((p) => p.id === m.produtoId))}</span>
                        {pode && <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {estado === "a-confirmar" && linhas.length > 0 && (
        <ul className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")} data-material-padrao>
          {porEquipamento(linhas, nomeEquip).map((g) => (
            <li key={g.id ?? "geral"} data-material-padrao-equip={g.id ?? "geral"}>
              <p className="px-3 pt-2 text-sm font-semibold text-ink-muted">{g.nome}</p>
              <ul>
                {g.linhas.map((l) => <LinhaDoPasso key={l.chave} l={l} x={x} catalogo={catalogo} onMudar={(f) => mudar(l.chave, f)} />)}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {estado === "a-confirmar" && invalida && <p className="px-1 text-sm text-atrasado-texto" data-qtd-material-padrao-invalida>Quantidade maior que zero, como 1 ou 0,5</p>}

      {estado !== "sem-material" && !x.bloqueada && (
        <div className={BARRA_DIVIDIDA} data-acrescentar-material>
          {/* Confirmado: "Adicionar" abre o modal de sempre (escolhe o equipamento); a confirmar: entra na lista */}
          {/* g2-43: o mesmo rótulo e ícone da aba Materiais ("Adicionar material"); o "Ler código" fica (a aba não lê) */}
          <button type="button" onClick={() => (estado === "confirmado" ? setAberto("novo") : setBusca(true))} data-buscar-material className={ACAO_BARRA}>
            <Plus className="w-5 h-5 text-primary-700" aria-hidden /> Adicionar material
          </button>
          <button type="button" onClick={() => setLeitor(true)} data-ler-codigo-material className={ACAO_BARRA}>
            <ScanLine className="w-5 h-5 text-primary-700" aria-hidden /> Ler código
          </button>
        </div>
      )}

      {estado === "a-confirmar" && !x.bloqueada && (
        <div className="space-y-2">
          {/* g2-42: sem nada previsto (nem acrescentado), o botão não aparece (antes, desabilitado sem explicação) */}
          {linhas.length > 0 && (
            <button type="button" onClick={confirmar} disabled={gravando || invalida} data-lancar-material-padrao data-confirmar-previsto
              className="w-full rounded-card border border-primary-200 bg-primary-50 text-primary-700 min-h-[52px] py-3 text-base font-semibold disabled:opacity-50 touch-target">
              {rotuloLancarLista(linhas, iniciais)}
            </button>
          )}
          <button type="button" onClick={() => void semMaterial(true)} data-nao-usei-material
            className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-2.5 text-base font-semibold touch-target">
            {usadoNoEscritorio ? "Não usei outro material" : "Não usei material"}
          </button>
        </div>
      )}

      {busca && <BuscaCatalogo catalogo={catalogo} onEscolher={(p) => { setBusca(false); void acrescentar(p); }} onFechar={() => setBusca(false)} />}
      {leitor && (
        <LeitorCodigo onFechar={() => setLeitor(false)} onLer={(codigo) => {
          setLeitor(false);
          const p = produtoDoCodigo(catalogo ?? [], codigo);
          if (p) void acrescentar(p);
          else toast("Código fora do catálogo.", "info");
        }} />
      )}
      {aberto && <ModalMaterial x={x} registrar={registrar} linha={aberto === "novo" ? null : aberto} onFechar={() => setAberto(null)} />}
    </section>
  );
}

/** Uma linha a confirmar: o nome (e "Do cliente"), − quantidade + e tirar */
function LinhaDoPasso({ l, x, catalogo, onMudar }: { l: LinhaPasso; x: ExecucaoTela; catalogo: ProdutoCatalogo[] | null; onMudar: (f: (l: LinhaPasso) => LinhaPasso | null) => void }) {
  const n = lerQtd(l.texto);
  const ruim = !qtdOk(n);
  const produto = catalogo?.find((p) => p.id === l.produtoId) ?? null;
  const uso = usoDoProduto({ ...produto, unidade: l.unidade });
  const campo = useQuantidadeUso(uso, l.texto, (texto) => onMudar((a) => ({ ...a, texto })));
  const rotulo = mostrarQtd(passoDaUnidade(uso?.unidadeUso ?? l.unidade));
  const andar = (d: 1 | -1) => onMudar((a) => ({ ...a, texto: mostrarQtd(andarQuantidade(lerQtd(a.texto), a.unidade, produto, d)) }));
  const avisoEscritorio = l.doCliente ? null : avisoDoEscritorio(x.doEscritorio, l.produtoId);
  // O saldo só aparece com o controle de estoque do veículo ligado (o catálogo traz o saldo); do cliente não sai do estoque
  const saldo = !l.doCliente && !ruim ? saldoDoUso(x, catalogo, null, produto) : null;
  const falta = saldo && arred(n) > saldo.disponivel;
  return (
    <li className="px-3 py-2 space-y-1.5" data-linha-material-padrao={l.chave}>
      {/* Dia inteiro simulado (2ª rodada, 22/12): ao lado dos botões, a 390 px, "Gás refrigerante R-32 (cilindro 9 kg)" e
          "Gás refrigerante R-410A…" viravam os dois "Gás refrigerant…": o nome inteiro fica numa linha própria */}
      <p className="text-base text-ink leading-snug break-words" data-nome-material-padrao>{l.nome}</p>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => andar(-1)} aria-label={`Menos ${rotulo} de ${l.nome}`} data-menos-material
          className="w-11 h-11 shrink-0 rounded-card border border-surface-border bg-white inline-flex items-center justify-center active:bg-surface-alt touch-target"><Minus className="w-5 h-5" aria-hidden /></button>
        <input inputMode="decimal" autoComplete="off" value={campo.texto} onChange={(e) => campo.mudar(e.target.value)}
          aria-label={`Quantidade de ${l.nome}${l.equipamento ? ` em ${l.equipamento}` : ""}`} aria-invalid={ruim || undefined} data-qtd-material-padrao
          className={cn("w-14 shrink-0 rounded-card border bg-white px-1 py-2 text-base font-semibold text-center tabular-nums", ruim ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border")} />
        <button type="button" onClick={() => andar(1)} aria-label={`Mais ${rotulo} de ${l.nome}`} data-mais-material
          className="w-11 h-11 shrink-0 rounded-card border border-surface-border bg-white inline-flex items-center justify-center active:bg-surface-alt touch-target"><Plus className="w-5 h-5" aria-hidden /></button>
        <span className="min-w-0 truncate text-sm text-ink-muted tabular-nums" data-unidade-material-padrao>{uso?.unidadeUso ?? l.unidade}{uso && !ruim && <> <EmEstoque uso={uso} estoque={n} /></>}</span>
        <button type="button" onClick={() => onMudar(() => null)} aria-label={`Tirar ${l.nome}${l.equipamento ? ` de ${l.equipamento}` : ""}`} data-tirar-material-padrao
          className="ml-auto w-10 h-11 shrink-0 inline-flex items-center justify-center rounded-card text-ink-muted active:bg-surface-alt touch-target"><X className="w-5 h-5" aria-hidden /></button>
      </div>
      <div className="flex items-center gap-3">
        <BotaoDoCliente ativo={l.doCliente} onTrocar={() => onMudar((a) => ({ ...a, doCliente: !a.doCliente }))} chave={l.chave} compacto />
        {/* A18 (varredura): âmbar é só do prazo; o saldo curto é aviso neutro, como no lançamento de material */}
        {falta && <span className="text-sm font-semibold text-ink" data-saldo-insuficiente>Saldo {textoQuantidade(Math.max(0, saldo.disponivel), l.unidade, produto)}</span>}
      </div>
      {avisoEscritorio && <p className="text-sm font-semibold text-ink" role="status" data-aviso-escritorio>{avisoEscritorio}</p>}
    </li>
  );
}

/** Busca no catálogo guardado no aparelho (sem sinal também): toque no produto acrescenta */
function BuscaCatalogo({ catalogo, onEscolher, onFechar }: { catalogo: ProdutoCatalogo[] | null; onEscolher: (p: ProdutoCatalogo) => void; onFechar: () => void }) {
  const [termo, setTermo] = useState("");
  const achados = useMemo(() => buscarNoCatalogo(catalogo ?? [], termo), [catalogo, termo]);
  // Sem nada digitado, a lista é o que está no veículo (um toque para acrescentar)
  const noVeiculo = useMemo(() => (termo.trim() ? [] : estoqueDoVeiculo(catalogo ?? [])), [catalogo, termo]);
  const lista = termo.trim() ? achados : noVeiculo;
  return (
    <Modal aberto titulo="Acrescentar material" onFechar={onFechar}>
      <div className="space-y-3" data-busca-catalogo>
        <div className="relative">
          <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input value={termo} onChange={(e) => setTermo(e.target.value)} autoFocus placeholder="Nome ou código" aria-label="Pesquisar no catálogo" data-busca-material
            className="w-full rounded-card border border-surface-border pl-10 pr-3 py-3.5 text-base" />
        </div>
        {catalogo === null && <p className="text-sm text-ink-muted">Carregando o catálogo</p>}
        {catalogo !== null && !catalogo.length && <PrimeiraVez compacto frase="Catálogo indisponível no celular." texto="Abra com sinal uma vez." data-catalogo-vazio />}
        {termo.trim() && catalogo !== null && !achados.length && <SemResultado compacto busca={termo.trim()} rotulo="Limpar pesquisa" onLimpar={() => setTermo("")} />}
        {noVeiculo.length > 0 && <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted" data-titulo-no-veiculo>No veículo</p>}
        <ul className="divide-y divide-surface-border max-h-[45vh] overflow-y-auto" data-resultados-material>
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onEscolher(p)} data-produto={p.id} className="w-full text-left py-3 flex items-center gap-3 active:bg-surface-alt touch-target">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{p.nome}</span>
                  <span className="flex gap-x-3 text-sm text-ink-muted">{p.codigo != null && <span>Cód. {p.codigo}</span>}<span>{p.unidade}</span>
                    {!termo.trim() && typeof p.saldo === "number" && <span className="tabular-nums" data-saldo-veiculo>{textoQuantidade(p.saldo, p.unidade, p)} no veículo</span>}</span>
                </span>
                <Plus className="w-5 h-5 text-primary-700 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
