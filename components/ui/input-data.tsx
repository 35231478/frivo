"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as KeyboardEventReact } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn, MESES_PT } from "@/lib/utils";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { chaveDiaBR } from "@/lib/fuso";
import { juntarIds, useCampo } from "@/components/ui/campo-contexto";

/** ISO (aaaa-mm-dd) → "dd/mm/aaaa" */
export function isoParaBr(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Ano fora daqui é erro de digitação ("0206"): passava, e a conta vencia no ano 206 */
const ANO_MIN = 1900, ANO_MAX = 2199;

/** "dd/mm/aaaa" → ISO, ou null se a data não existir (31/02, 00/13, ano 0206…) */
export function brParaIso(br: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br);
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < ANO_MIN || a > ANO_MAX) return null;
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Completa a data digitada pela metade, ao sair do campo (como no Conta Azul): "5" vira o dia 5 deste mês, "0503" o
 * 5 de março deste ano, "050326" o ano 2026. `hojeIso` é o dia de hoje (aaaa-mm-dd). Devolve "dd/mm/aaaa" ou null
 * (nada a completar, ou a data não existe).
 */
export function completarData(digitado: string, hojeIso: string): string | null {
  const n = digitado.replace(/\D/g, "");
  const [ano, mes] = [hojeIso.slice(0, 4), hojeIso.slice(5, 7)];
  let br: string | null = null;
  if (n.length === 1 || n.length === 2) br = `${n.padStart(2, "0")}/${mes}/${ano}`;
  else if (n.length === 4) br = `${n.slice(0, 2)}/${n.slice(2, 4)}/${ano}`;
  else if (n.length === 6) br = `${n.slice(0, 2)}/${n.slice(2, 4)}/20${n.slice(4, 6)}`;
  return br && brParaIso(br) ? br : null;
}

/** O dia `iso` mais `dias` (aaaa-mm-dd) */
export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Máscara enquanto digita: só números, barras automáticas, até 8 dígitos. */
export function mascararData(digitado: string): string {
  const n = digitado.replace(/\D/g, "").slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4, 8)].filter(Boolean).join("/");
}

const VERBO_GRAVAR = /^(Salvar|Cadastrar|Criar|Registrar|Lançar|Gerar|Confirmar|Informar|Aplicar)\b/;

/**
 * O clique que tirou o foco da data errada e caiu num "Salvar" não vale: gravaria a data de antes sem dar tempo de ler o
 * aviso. O próximo toque ou tecla já é outra ação (o pointerdown deste clique veio antes do blur).
 */
function segurarOSalvarDesteClique() {
  const soltar = () => {
    document.removeEventListener("click", noClique, true);
    document.removeEventListener("pointerdown", soltar, true);
    document.removeEventListener("keydown", soltar, true);
  };
  const noClique = (e: MouseEvent) => {
    soltar();
    const b = (e.target as Element | null)?.closest?.("button");
    if (b && (b.type === "submit" || VERBO_GRAVAR.test((b.textContent ?? "").trim()))) { e.preventDefault(); e.stopPropagation(); }
  };
  document.addEventListener("click", noClique, true);
  document.addEventListener("pointerdown", soltar, true);
  document.addEventListener("keydown", soltar, true);
}

/** O botão do mouse está apertado (no toque, o navegador imita o aperto na hora do clique) */
let apertado = false;
if (typeof document !== "undefined") {
  document.addEventListener("mousedown", () => { apertado = true; }, true);
  for (const fim of ["mouseup", "dragend"]) document.addEventListener(fim, () => { apertado = false; }, true);
}

/**
 * O aviso empurra o que está embaixo: surgindo entre o apertar e o soltar, o botão clicado sairia do lugar e o clique se
 * perderia. Quem saiu do campo clicando vê o aviso assim que solta; quem saiu com Tab ou Enter, na hora. Devolve como
 * desistir.
 */
function quandoSoltar(fazer: () => void): () => void {
  if (!apertado) { fazer(); return () => {}; }
  let espera: ReturnType<typeof setTimeout> | undefined;
  const parar = () => {
    clearTimeout(espera);
    for (const fim of ["mouseup", "dragend"]) document.removeEventListener(fim, soltou, true);
  };
  // Depois do clique, que vem junto com o soltar
  const soltou = () => { parar(); espera = setTimeout(fazer, 0); };
  for (const fim of ["mouseup", "dragend"]) document.addEventListener(fim, soltou, true);
  return parar;
}

/**
 * UX-8 (G1): data SEMPRE em dd/mm/aaaa, qualquer que seja o idioma do sistema operacional
 * (o <input type="date"> nativo mostra mm/dd/yyyy num navegador em inglês). Continua com o
 * calendário do aparelho no botão ao lado. Trabalha com ISO (aaaa-mm-dd) para fora, igual ao
 * input nativo — troca direta. Com `name`, um campo oculto leva o ISO em formulários GET.
 *
 * Com `referencia` ou `destaque` (o prazo da gaveta do calendário), o botão abre o calendário DA CASA
 * em vez do nativo: o nativo não deixa escolher o mês em que abre nem marcar um dia. Abre no mês da
 * data do campo ou, vazio, no da `referencia` (o dia da visita); o `destaque` aparece marcado e
 * anunciado ("dia da visita"). Sem essas props, nada muda: o calendário do aparelho, como sempre.
 *
 * Sem mouse: digita-se a data (as barras entram sozinhas; "5", "0503" e "050326" se completam ao sair do campo), H põe
 * a data de hoje, ↑ e ↓ andam um dia, e Alt+↓ (ou F4) abre o calendário. O botão do calendário fica fora do Tab: o Tab
 * vai de campo em campo.
 *
 * Data que não existe ou pela metade ("31/02/2026", "10/01/2") não fica na tela ao sair do campo: o valor entregue seria
 * o anterior, e era ele que se salvava. No campo obrigatório ela esvazia, e o formulário recusa; nos outros, volta a
 * última data certa, como no Conta Azul. Nos dois casos o aviso diz o que houve, embaixo do campo e no lugar dele: o que
 * vem depois desce, nada fica coberto.
 */
export function InputData({ value, defaultValue, onChange, name, id, className, placeholder = "dd/mm/aaaa", title, disabled, "aria-label": ariaLabel, referencia, destaque, rotuloDestaque = "dia da visita" }: {
  value?: string;
  defaultValue?: string;
  onChange?: (iso: string) => void;
  name?: string;
  id?: string;
  className?: string;
  placeholder?: string;
  title?: string;
  disabled?: boolean;
  "aria-label"?: string;
  /** "AAAA-MM-DD": o mês em que o calendário abre quando o campo está vazio (ex.: o dia da visita) */
  referencia?: string;
  /** "AAAA-MM-DD": o dia marcado no calendário (ex.: o dia da visita) */
  destaque?: string;
  /** Como o dia marcado é anunciado (padrão "dia da visita") */
  rotuloDestaque?: string;
}) {
  const controlado = value !== undefined;
  const [texto, setTexto] = useState(isoParaBr(controlado ? value : defaultValue));
  const [iso, setIso] = useState((controlado ? value : defaultValue) ?? "");
  const nativo = useRef<HTMLInputElement>(null);
  const texto$ = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  // O calendário da casa (com mês de abertura e dia marcado) só quando quem usa pede
  const daCasa = !!(referencia || destaque);
  const [aberto, setAberto] = useState(false);

  const [aviso, setAviso] = useState("");

  // Valor vindo de fora (ex.: reset do formulário) prevalece
  useEffect(() => {
    if (!controlado) return;
    setIso(value ?? "");
    setTexto((t) => (brParaIso(t) === (value ?? "") ? t : isoParaBr(value)));
  }, [controlado, value]);

  function aplicar(novoIso: string) {
    setIso(novoIso);
    onChange?.(novoIso);
  }

  // O calendário: o da casa, ou o do aparelho
  function abrirCalendario() {
    if (disabled) return;
    if (daCasa) { setAberto(true); return; }
    const el = nativo.current; if (!el) return; try { el.showPicker(); } catch { el.click(); }
  }

  const campo = useCampo();
  const avisoId = useId();
  // O aviso que espera o clique terminar: a tela fechada ou a data digitada de novo o cancelam
  const desistir = useRef<(() => void) | null>(null);
  useEffect(() => () => desistir.current?.(), []);
  const limparAviso = () => { desistir.current?.(); setAviso(""); };
  // O formulário acusou o campo ("Informe o vencimento"): fica a mensagem dele, uma só
  const acusado = !!campo?.invalido;
  useEffect(() => { if (acusado) setAviso(""); }, [acusado]);

  /** Ao sair do campo (ou Enter): completa a data, ou não deixa a que não existe parecer que vale. Devolve se ficou certa */
  function conferir(): boolean {
    if (!texto || brParaIso(texto)) return true;
    const completo = completarData(texto, chaveDiaBR(new Date()));
    if (completo) { setTexto(completo); aplicar(brParaIso(completo)!); return true; }
    const antes = isoParaBr(iso);
    // Uma data antiga já gravada assim: quem só passou pelo campo não perde nada
    if (texto === antes) return true;
    const volta = campo?.obrigatorio ? "" : antes;
    const novo = volta ? `${texto} não é uma data. Ficou ${volta}.` : `${texto} não é uma data.`;
    desistir.current?.();
    desistir.current = quandoSoltar(() => setAviso(novo));
    setTexto(volta);
    if (!volta && iso) aplicar("");
    return false;
  }

  // Data que não existe, ou o FormField de fora diz que o campo está com erro
  const invalida = (texto.length === 10 && !brParaIso(texto)) || (!!aviso && !texto) || !!campo?.invalido;

  return (
    <div className={className}>
      <div className="relative">
        <input
          ref={texto$} id={id} type="text" inputMode="numeric" autoComplete="off" placeholder={placeholder} title={title} disabled={disabled}
          aria-label={ariaLabel} aria-invalid={invalida || undefined} aria-describedby={juntarIds(campo?.descricaoId, aviso && avisoId)} data-input-data value={texto}
          aria-keyshortcuts="H ArrowUp ArrowDown Alt+ArrowDown"
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) return;
            const hoje = chaveDiaBR(new Date());
            const por = (novo: string) => { e.preventDefault(); limparAviso(); setTexto(isoParaBr(novo)); aplicar(novo); };
            if ((e.key === "ArrowDown" && e.altKey) || e.key === "F4") { e.preventDefault(); abrirCalendario(); return; }
            if (e.altKey) return;
            if (e.key === "Enter") { if (!conferir()) e.preventDefault(); return; }
            if (e.key === "h" || e.key === "H") { por(hoje); return; }
            if (e.key === "ArrowUp" || e.key === "ArrowDown") por(somarDias(brParaIso(texto) ?? hoje, brParaIso(texto) ? (e.key === "ArrowUp" ? 1 : -1) : 0));
          }}
          onBlur={() => { if (!conferir()) segurarOSalvarDesteClique(); }}
          onChange={(e) => {
            const t = mascararData(e.target.value);
            setTexto(t); limparAviso();
            if (!t) aplicar("");
            else { const i = brParaIso(t); if (i) aplicar(i); }
          }}
          className={cn(
            "w-full bg-white border rounded-lg pl-3 pr-10 max-md:pr-12 py-2.5 text-sm text-ink focus:outline-none focus:ring-4 transition-all disabled:opacity-60",
            invalida ? "border-atrasado focus:border-atrasado focus:ring-atrasado/10" : "border-surface-campo focus:border-primary-500 focus:ring-primary-500/10",
          )}
        />
        <button
          ref={botao} type="button" disabled={disabled} aria-label="Abrir calendário" data-abrir-calendario tabIndex={-1}
          aria-haspopup={daCasa ? "dialog" : undefined} aria-expanded={daCasa ? aberto : undefined}
          onClick={() => {
            if (daCasa) { setAberto((a) => !a); return; }
            abrirCalendario();
          }}
          // No celular o botão ocupa a ponta direita do campo inteira (44 px de largura × a altura do campo)
          className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded text-ink-subtle hover:text-primary-600 disabled:opacity-50 max-md:right-0 max-md:top-0 max-md:bottom-0 max-md:translate-y-0 max-md:w-11 max-md:flex max-md:items-center max-md:justify-center"
        >
          <CalendarDays className="w-4 h-4" />
        </button>
        {daCasa ? (
          aberto && !disabled && (
            <CalendarioDoMes
              valor={iso} referencia={referencia} destaque={destaque} rotuloDestaque={rotuloDestaque} rotulo={ariaLabel}
              ignorar={botao}
              onEscolher={(dia) => { limparAviso(); setTexto(isoParaBr(dia)); aplicar(dia); setAberto(false); texto$.current?.focus(); }}
              onFechar={(devolverFoco) => { setAberto(false); if (devolverFoco) botao.current?.focus(); }}
            />
          )
        ) : (
          /* Calendário do aparelho (invisível): escolheu, vira dd/mm/aaaa no campo */
          <input
            ref={nativo} type="date" tabIndex={-1} aria-hidden value={iso}
            onChange={(e) => { limparAviso(); setTexto(isoParaBr(e.target.value)); aplicar(e.target.value); }}
            className="absolute right-0 bottom-0 w-0 h-0 opacity-0 pointer-events-none"
          />
        )}
      </div>
      {name && <input type="hidden" name={name} value={iso} />}
      {aviso && <p id={avisoId} role="alert" data-aviso-data className="mt-1 text-xs font-medium text-atrasado-texto">{aviso}</p>}
    </div>
  );
}
(InputData as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

/* ───────── o calendário da casa: um mês, com o dia marcado ───────── */

const SEMANA_CURTA = ["D", "S", "T", "Q", "Q", "S", "S"];
const SEMANA_LONGA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const partesIso = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? { ano: Number(m[1]), mes: Number(m[2]) - 1, dia: Number(m[3]) } : null;
};
const isoDe = (ano: number, mes: number, dia: number) => new Date(Date.UTC(ano, mes, dia)).toISOString().slice(0, 10);
const somar = (iso: string, dias: number) => { const p = partesIso(iso)!; return isoDe(p.ano, p.mes, p.dia + dias); };
const nomeDoMes = (ano: number, mes: number) => `${MESES_PT[mes]} de ${ano}`;
const porExtenso = (iso: string) => { const p = partesIso(iso)!; return `${p.dia} de ${MESES_PT[p.mes].toLowerCase()} de ${p.ano}`; };

/**
 * Um mês em grade (domingo a sábado, seis semanas), num balão sob o campo. Acessível: diálogo com nome,
 * grade de botões (setas andam pelos dias, virando o mês; Enter escolhe), o dia marcado com
 * `aria-current` e o nome dele no rótulo, Esc fecha e devolve o foco ao botão. Clique fora fecha.
 */
function CalendarioDoMes({ valor, referencia, destaque, rotuloDestaque, rotulo, ignorar, onEscolher, onFechar }: {
  valor: string; referencia?: string; destaque?: string; rotuloDestaque: string; rotulo?: string;
  /** O botão que abre: o clique nele não conta como "fora" (ele mesmo fecha) */
  ignorar: React.RefObject<HTMLButtonElement | null>;
  onEscolher: (iso: string) => void;
  onFechar: (devolverFoco: boolean) => void;
}) {
  const hoje = chaveDiaBR(new Date());
  // Abre no mês do valor; vazio, no da referência (o dia da visita); sem nada, no de hoje
  const inicio = [valor, referencia, destaque, hoje].find((v) => partesIso(v)) ?? hoje;
  const [foco, setFoco] = useState(inicio);
  const p = partesIso(foco)!;
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(onFechar);
  fechar.current = onFechar;

  // Esc fecha SÓ o calendário (a gaveta em volta fica): escuta na captura, antes da gaveta
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); fechar.current(true); } };
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (caixa.current?.contains(alvo) || ignorar.current?.contains(alvo)) return;
      fechar.current(false);
    };
    document.addEventListener("keydown", tecla, true);
    document.addEventListener("mousedown", fora, true);
    return () => { document.removeEventListener("keydown", tecla, true); document.removeEventListener("mousedown", fora, true); };
  }, [ignorar]);

  // O dia em foco recebe o foco do teclado (ao abrir e ao andar com as setas)
  useEffect(() => { caixa.current?.querySelector<HTMLButtonElement>(`[data-dia-calendario="${foco}"]`)?.focus(); }, [foco]);

  const primeiro = new Date(Date.UTC(p.ano, p.mes, 1)).getUTCDay();
  const dias = Array.from({ length: 42 }, (_, i) => isoDe(p.ano, p.mes, 1 - primeiro + i));
  const mudarMes = (n: number) => { const alvo = new Date(Date.UTC(p.ano, p.mes + n, 1)); const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate(); setFoco(isoDe(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(p.dia, ultimo))); };
  const andar = (e: KeyboardEventReact<HTMLDivElement>) => {
    const passos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in passos) { e.preventDefault(); setFoco(somar(foco, passos[e.key])); }
    else if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); mudarMes(e.key === "PageUp" ? -1 : 1); }
  };
  const titulo = nomeDoMes(p.ano, p.mes);

  return (
    <div
      ref={caixa} role="dialog" aria-label={rotulo ? `Escolher a data: ${rotulo}` : "Escolher a data"} data-calendario-popover
      className="absolute right-0 top-full mt-1 z-50 w-72 max-md:w-[20.5rem] max-md:max-w-[calc(100vw-2rem)] rounded-lg border border-surface-border bg-white shadow-elevated p-3"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <button type="button" onClick={() => mudarMes(-1)} aria-label="Mês anterior" data-mes-anterior className={cn("p-1 rounded text-ink-muted hover:bg-surface-alt", ALVO_TOQUE)}><ChevronLeft className="w-4 h-4" aria-hidden /></button>
        <span className="text-sm font-semibold text-ink" aria-live="polite" data-mes-calendario>{titulo}</span>
        <button type="button" onClick={() => mudarMes(1)} aria-label="Próximo mês" data-mes-seguinte className={cn("p-1 rounded text-ink-muted hover:bg-surface-alt", ALVO_TOQUE)}><ChevronRight className="w-4 h-4" aria-hidden /></button>
      </div>
      <div role="grid" aria-label={titulo} onKeyDown={andar}>
        <div role="row" className="grid grid-cols-7 mb-1">
          {SEMANA_CURTA.map((d, i) => <span key={i} role="columnheader" aria-label={SEMANA_LONGA[i]} className="text-center text-[11px] font-medium text-ink-subtle">{d}</span>)}
        </div>
        {Array.from({ length: 6 }, (_, semana) => (
          <div key={semana} role="row" className="grid grid-cols-7 gap-0.5">
            {dias.slice(semana * 7, semana * 7 + 7).map((dia) => {
              const doMes = partesIso(dia)!.mes === p.mes;
              const escolhido = dia === valor, marcado = dia === destaque;
              return (
                <span key={dia} role="gridcell" aria-selected={escolhido}>
                  <button
                    type="button" tabIndex={dia === foco ? 0 : -1} data-dia-calendario={dia}
                    data-dia-destaque={marcado || undefined} aria-current={marcado ? "date" : undefined}
                    aria-label={`${porExtenso(dia)}${marcado ? `, ${rotuloDestaque}` : ""}${dia === hoje ? ", hoje" : ""}`}
                    onClick={() => onEscolher(dia)}
                    className={cn(
                      "w-full h-8 max-md:h-11 rounded-md text-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-acento",
                      escolhido ? "bg-acento text-white font-semibold" : marcado ? "bg-acento-claro text-acento-hover font-semibold ring-1 ring-acento" : "hover:bg-surface-alt",
                      !escolhido && !marcado && (doMes ? "text-ink" : "text-ink-subtle"),
                      dia === hoje && !escolhido && "underline underline-offset-2",
                    )}
                  >
                    {partesIso(dia)!.dia}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {destaque && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-muted" data-legenda-destaque>
          <span className="w-2.5 h-2.5 rounded-sm bg-acento-claro ring-1 ring-acento" aria-hidden /> {rotuloDestaque.replace(/^./, (c) => c.toUpperCase())}
        </p>
      )}
    </div>
  );
}
