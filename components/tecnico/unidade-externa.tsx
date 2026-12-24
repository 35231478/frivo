"use client";

/**
 * Item 12 (2ª rodada, A30+A31) — a UNIDADE EXTERNA depois do cadastro, pelo "⋯" do equipamento:
 *  - na evaporadora: ler a etiqueta da condensadora, escolher uma condensadora cadastrada na unidade (a sala em
 *    destaque), a sugestão num toque (nunca liga sozinha), desligar (com o Desfazer) e, no split 1 para 1, os dados da
 *    externa no mesmo cadastro (capacidade, fluido, tensão e o Local com as opções rápidas da empresa);
 *  - na condensadora: "Ligar evaporadoras" (as sugeridas primeiro, num toque) e desligar;
 *  - nos dois: até 5 fotos da unidade externa (o aparelho e onde ele fica), com a câmera do app.
 * Tudo vai pela fila do aparelho (vale sem sinal). Ligar/desligar e as fotos aparecem na hora; o servidor confere a
 * permissão (Equipamentos › Editar), a empresa e o cliente da OS (lib/execucao/unidade-externa-campo). Os DADOS da
 * externa são uma correção do cadastro (A24/A30, `corrigirEquipamento`) e seguem o modo da empresa: com conferência
 * aparecem na hora; só sugere, o cadastro na tela não muda e a sugestão aparece à parte; "Não", a edição não aparece.
 * A etiqueta sem sinal: a mesma frase e o mesmo "lê quando o sinal voltar" do cadastro (A23).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Link2, Search, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import { TelaInterna } from "@/components/tecnico/tela-interna";
import { CARTAO, LEGENDA, TITULO_GRUPO } from "@/components/tecnico/grade";
import { BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { useTecnico } from "@/components/tecnico/contexto";
import { FaixaDesfazer, mostrarDesfazer } from "@/components/tecnico/desvincular";
import { StatusLeitura, imagemParaLeitura, type Leitura } from "@/components/tecnico/cadastro-equipamento";
import { CamposDaExterna } from "@/components/tecnico/campos-externa";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { guardarEtiqueta, lerImagemDaEtiqueta, type LeituraImagem } from "@/lib/tecnico/offline/etiqueta-guardada";
import { MSG_LIDO_ETIQUETA, MSG_NADA_LIDO_ETIQUETA, MSG_NAO_LEU_ETIQUETA, MSG_SEM_SINAL_ETIQUETA } from "@/lib/tecnico/etiqueta-sem-sinal";
import { equipamentoBateBusca } from "@/lib/tecnico/abas-os";
import { detalheNaLista, subtituloCandidato, tituloNaLista } from "@/lib/tecnico/lista-unidade";
import { condensadorasParaLigar, ehUnidadeExterna, internasLigadas } from "@/lib/equipamento-externa";
import {
  MAX_FOTOS_EXTERNA, MSG_EXTERNA_SALVA, MSG_EXTERNA_SUGERIDA, correcaoDaExterna, evaporadorasParaLigar, externaDaEtiqueta, formDaEtiqueta, formDaExterna,
  fotosDaExterna, linhasDaSugestao, mudancasDaExterna, sugerirCondensadora, sugerirEvaporadoras, textoLigacao, type CamposExterna, type FormExterna,
} from "@/lib/tecnico/unidade-externa";
import type { EquipamentoInfo, ExecucaoTela, FotoExterna, NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** O que a pessoa pode nesta tela: ligar/desligar e as fotos (Equipamentos › Editar) e os dados (o modo da correção) */
export interface PodeExterna { ligar: boolean; dados: boolean }

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const BOTAO = "w-full min-h-[52px] rounded-card border border-surface-border bg-white px-4 text-base font-semibold text-ink inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target disabled:opacity-40";
const BOTAO_PRIMARIO = "w-full min-h-[52px] rounded-card bg-primary-600 px-4 text-base font-bold text-white inline-flex items-center justify-center gap-2 touch-target disabled:opacity-40";
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

/** O equipamento é a unidade externa (condensadora/VRF)? */
export const equipamentoEhExterno = (e: Pick<EquipamentoInfo, "tipo" | "tipoChave">) => ehUnidadeExterna({ chave: e.tipoChave ?? null, nome: e.tipo?.nome ?? null });

/* ═════════════════════ As gravações (com o Desfazer) ═════════════════════ */

function useGravarExterna(x: ExecucaoTela, registrar: Registrar) {
  const { motor } = useTecnico();
  const atividadeId = x.atividade.id;

  /** Liga (ou desliga, com null) e mostra o Desfazer: ainda no aparelho, sai da fila; já subiu, volta ao de antes */
  async function ligar(equipamentoIds: string[], condensadoraId: string | null, antes: Map<string, string | null>, texto: string) {
    await registrar([{ tipo: "ligarExterna", atividadeId, dados: { condensadoraId, equipamentoIds } }]);
    mostrarDesfazer(texto, async () => {
      const op = motor && (await motor.banco.filaDaAtividade(atividadeId))
        .filter((o) => o.tipo === "ligarExterna" && o.dados.condensadoraId === condensadoraId && o.dados.equipamentoIds.join() === equipamentoIds.join()).pop();
      if (motor && op?.seq !== undefined && op.estado !== "enviada" && (await motor.retirarPendentes([op.seq]))) return;
      // Já subiu: cada uma volta para a condensadora de antes (as que estavam soltas, soltas)
      const grupos = new Map<string | null, string[]>();
      for (const id of equipamentoIds) { const a = antes.get(id) ?? null; grupos.set(a, [...(grupos.get(a) ?? []), id]); }
      await registrar([...grupos].map(([c, ids]) => ({ tipo: "ligarExterna" as const, atividadeId, dados: { condensadoraId: c, equipamentoIds: ids } })));
    });
  }

  async function foto(equipamentoId: string, dataUrl: string) {
    await registrar([{ tipo: "fotoExterna", atividadeId, dados: { equipamentoId, clientId: novoClientId(), dataUrl } }]);
    toast("Foto da unidade externa guardada.");
  }

  /** Só a foto ainda no aparelho sai (a que já subiu fica: o escritório apaga) */
  async function tirarFoto(f: FotoExterna) {
    const op = motor && f.clientId ? (await motor.banco.filaDaAtividade(atividadeId)).find((o) => o.tipo === "fotoExterna" && o.dados.clientId === f.clientId) : null;
    if (motor && op?.seq !== undefined && op.estado !== "enviada" && (await motor.retirarPendentes([op.seq]))) { toast("Foto excluída."); return; }
    toast("A foto já subiu: só o escritório exclui.", "info");
  }
  return { ligar, foto, tirarFoto };
}

/* ═════════════════════ A tela ═════════════════════ */

/**
 * A tela cheia da unidade externa (o "⋯" do equipamento). Evaporadora: "Unidade externa"; condensadora: "Ligar
 * evaporadoras". `conhecidos`: os equipamentos da OS e da unidade como a tela mostra agora (com a fila aplicada).
 */
export function TelaUnidadeExterna({ e, x, registrar, conhecidos, endereco, pode = { ligar: true, dados: true }, onFechar }: {
  e: EquipamentoInfo; x: ExecucaoTela; registrar: Registrar; conhecidos: readonly EquipamentoInfo[]; endereco?: string | null; pode?: PodeExterna; onFechar: () => void;
}) {
  // A versão da OS vale (tem a fila desta atividade aplicada); depois, a da unidade
  const lista = useMemo(() => {
    const vistos = new Set<string>();
    return [...x.equipamentos.map((q) => q.equipamento), ...conhecidos].filter((c) => !vistos.has(c.id) && !!vistos.add(c.id));
  }, [x.equipamentos, conhecidos]);
  const atual = lista.find((c) => c.id === e.id) ?? e;
  const externo = equipamentoEhExterno(atual);
  return (
    <TelaInterna aberto titulo={externo ? "Ligar evaporadoras" : "Unidade externa"} voltar="o equipamento" onFechar={onFechar}>
      {externo
        ? <LigarEvaporadoras cond={atual} lista={lista} x={x} registrar={registrar} endereco={endereco} />
        : <DaEvaporadora e={atual} lista={lista} x={x} registrar={registrar} endereco={endereco} pode={pode} />}
      <FaixaDesfazer />
    </TelaInterna>
  );
}

/** A linha de uma condensadora/evaporadora: a sala em destaque, o tipo/capacidade/marca/TAG e o setor */
function LinhaEquip({ c, extra }: { c: EquipamentoInfo; extra?: React.ReactNode }) {
  const detalhe = detalheNaLista(c);
  // A TAG já está no detalhe: aqui só o setor (ou o local que não repete a sala)
  const sub = subtituloCandidato({ ...c, tag: null });
  return (
    <span className="min-w-0 flex-1 leading-snug text-left">
      <span className="block text-base font-bold text-ink break-words">{tituloNaLista(c)}</span>
      {detalhe && <span className="block text-sm text-ink break-words">{detalhe}</span>}
      {sub && <span className="block text-sm text-ink-muted break-words">{sub}</span>}
      {extra}
    </span>
  );
}

function DaEvaporadora({ e, lista, x, registrar, endereco, pode }: { e: EquipamentoInfo; lista: EquipamentoInfo[]; x: ExecucaoTela; registrar: Registrar; endereco?: string | null; pode: PodeExterna }) {
  const { config, motor } = useTecnico();
  const gravar = useGravarExterna(x, registrar);
  const candidatas = useMemo(() => condensadorasParaLigar(lista, e.id), [lista, e.id]);
  const ligada = e.ligadaAId ? lista.find((c) => c.id === e.ligadaAId) ?? null : null;
  const [lida, setLida] = useState<CamposExterna | null>(null);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [escolher, setEscolher] = useState(false);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<FormExterna>(() => formDaExterna(e.externa));
  const [salvando, setSalvando] = useState(false);
  // Os dados da externa (split 1 para 1): só sem condensadora ligada, e se a empresa deixa o técnico corrigir
  const comDados = pode.dados && !e.ligadaAId;
  const sugestao = pode.ligar && (!e.ligadaAId || lida) ? sugerirCondensadora(e, candidatas, lida) : null;
  const mudancas = mudancasDaExterna(e.externa, form);
  const sugerida = linhasDaSugestao(e.externaSugerida);
  const filtradas = candidatas.filter((c) => c.id !== e.ligadaAId && equipamentoBateBusca(c, busca));
  const marca = { osNumero: x.os.numero, endereco: endereco ?? null };
  // A23: a foto da etiqueta reduzida fica guardada — "Ler de novo" e a leitura quando o sinal voltar usam a MESMA foto
  const imagem = useRef<string | null>(null);
  const agora = useRef({ e, form, leitura, candidatas, comDados });
  agora.current = { e, form, leitura, candidatas, comDados };

  async function ligarA(c: EquipamentoInfo) {
    setEscolher(false); setBusca("");
    await gravar.ligar([e.id], c.id, new Map([[e.id, e.ligadaAId ?? null]]), textoLigacao(tituloNaLista(c)));
  }
  async function desligar() {
    await gravar.ligar([e.id], null, new Map([[e.id, e.ligadaAId ?? null]]), textoLigacao(null));
  }
  /** O resultado da leitura: a série de uma condensadora cadastrada vira a sugestão; senão, preenche só o vazio */
  function mostrarLeitura(r: LeituraImagem) {
    if (r.tipo === "semSinal") { setLeitura({ tipo: "aviso", texto: MSG_SEM_SINAL_ETIQUETA, esperaSinal: true }); return; }
    if (r.tipo !== "lida") { setLeitura({ tipo: "aviso", texto: MSG_NAO_LEU_ETIQUETA }); return; }
    const { e: q, form: f, candidatas: cs, comDados: dados } = agora.current;
    const lido = externaDaEtiqueta(r.campos);
    setLida(lido);
    const s = pode.ligar ? sugerirCondensadora(q, cs, lido) : null;
    if (s && lido.numeroSerie && s.equipamento.numeroSerie && s.motivo.startsWith("Mesma série")) { setLeitura({ tipo: "ok", texto: `Etiqueta de ${tituloNaLista(s.equipamento)}.` }); return; }
    if (!dados) { setLeitura(Object.keys(lido).length ? { tipo: "ok", texto: "Lido da etiqueta." } : { tipo: "aviso", texto: MSG_NADA_LIDO_ETIQUETA }); return; }
    const p = formDaEtiqueta(f, lido);
    setForm(p.form);
    setLeitura(p.n ? { tipo: "ok", texto: MSG_LIDO_ETIQUETA } : { tipo: "aviso", texto: MSG_NADA_LIDO_ETIQUETA });
  }
  async function lerEtiqueta() {
    if (!imagem.current) return;
    if (semSinal()) { setLeitura({ tipo: "aviso", texto: MSG_SEM_SINAL_ETIQUETA, esperaSinal: true }); return; }
    setLeitura({ tipo: "lendo" });
    mostrarLeitura(await lerImagemDaEtiqueta(x.atividade.id, imagem.current));
  }
  async function lerEtiquetaDoArquivo(arquivo: File) {
    setLeitura(null);
    imagem.current = await imagemParaLeitura(arquivo);
    if (!imagem.current) { setLeitura({ tipo: "aviso", texto: MSG_NAO_LEU_ETIQUETA }); return; }
    await lerEtiqueta();
  }
  // A23: o sinal voltou com a tela aberta — a etiqueta que esperava é lida sozinha (a mesma foto). Fechada a tela antes,
  // a foto fica guardada no aparelho e é lida quando houver sinal (o mesmo caminho do cadastro: só preenche o vazio)
  useEffect(() => {
    const aoVoltar = () => { if (agora.current.leitura?.tipo === "aviso" && agora.current.leitura.esperaSinal) void lerEtiqueta(); };
    window.addEventListener("online", aoVoltar);
    return () => {
      window.removeEventListener("online", aoVoltar);
      const { leitura: l, e: q, comDados: dados } = agora.current;
      if (motor && imagem.current && l?.tipo === "aviso" && l.esperaSinal && dados && x.equipamentos.some((v) => v.equipamento.id === q.id)) {
        void guardarEtiqueta(motor.banco, { atividadeId: x.atividade.id, equipamentoId: q.id, onde: "externa", imagem: imagem.current, osNumero: x.os.numero }).catch(() => undefined);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * A24/A30: os dados vão como correção do cadastro. Com conferência, valem na tela na hora (o escritório confere
   * depois); só sugere, o cadastro na tela fica como está e a sugestão aparece à parte, a conferir
   */
  async function salvar() {
    setSalvando(true);
    try {
      const naTela = config.corrigirEquipamento !== "SUGERE";
      await registrar([{ tipo: "corrigirEquipamento", atividadeId: x.atividade.id, equipamentoId: e.id, dados: { campos: correcaoDaExterna(mudancas) }, ...(naTela && { correcaoNaTela: true }) }]);
      if (!naTela) setForm(formDaExterna(e.externa));
      toast(naTela ? MSG_EXTERNA_SALVA : MSG_EXTERNA_SUGERIDA);
    } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-tela-unidade-externa={e.id}>
      {e.ligadaAId && (
        <section className="space-y-2" data-externa-ligada={e.ligadaAId}>
          <h3 className={TITULO_GRUPO}>Ligada a</h3>
          <div className={cn(CARTAO, "p-3 space-y-3")}>
            {ligada ? <LinhaEquip c={ligada} /> : <p className="text-base font-semibold text-ink">Unidade externa cadastrada</p>}
            {pode.ligar && <div className="grid grid-cols-2 gap-2">
              {candidatas.some((c) => c.id !== e.ligadaAId) && (
                <button type="button" onClick={() => setEscolher(true)} data-trocar-externa className={BOTAO}>Trocar</button>
              )}
              <button type="button" onClick={() => void desligar()} data-desligar-externa className={cn(BOTAO, "col-start-2")}>
                <Unlink className="w-5 h-5 text-ink-muted" aria-hidden /> Desligar
              </button>
            </div>}
          </div>
        </section>
      )}

      {sugestao && (
        <section className="space-y-2" data-sugestao-externa={sugestao.equipamento.id}>
          <h3 className={TITULO_GRUPO}>Sugestão</h3>
          <button type="button" onClick={() => void ligarA(sugestao.equipamento)} data-ligar-sugestao
            className={cn(CARTAO, "w-full min-h-[56px] p-3 flex items-center gap-3 active:bg-surface-alt touch-target")}>
            <LinhaEquip c={sugestao.equipamento} extra={<span className={cn("block pt-0.5", LEGENDA)} data-motivo-sugestao>{sugestao.motivo}</span>} />
            <span className="shrink-0 inline-flex items-center gap-1 text-base font-semibold text-primary-700"><Link2 className="w-5 h-5" aria-hidden /> Ligar</span>
          </button>
        </section>
      )}

      {(pode.ligar || comDados) && (
        <section className="space-y-2" data-externa-acoes>
          <BotaoFoto onde="etiqueta" rotulo="Ler etiqueta" aoEscolher={(f) => void lerEtiquetaDoArquivo(f)} className="w-full min-h-[52px] text-base" />
          <StatusLeitura leitura={leitura} onLerDeNovo={leitura?.tipo === "aviso" && imagem.current ? () => { void lerEtiqueta(); } : undefined} />
          {pode.ligar && !e.ligadaAId && candidatas.length > 0 && !escolher && (
            <button type="button" onClick={() => setEscolher(true)} data-escolher-condensadora className={BOTAO}>Escolher da lista</button>
          )}
        </section>
      )}

      {escolher && (
        <section className="space-y-2" data-lista-condensadoras>
          <h3 className={TITULO_GRUPO}>Condensadoras deste local</h3>
          {candidatas.length > 5 && (
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-subtle" aria-hidden />
              <input value={busca} onChange={(ev) => setBusca(ev.target.value)} type="search" aria-label="Pesquisar condensadora" data-busca-condensadora className={cn(campo, "pl-10")} placeholder="Sala, marca, série" />
            </label>
          )}
          <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")}>
            {filtradas.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => void ligarA(c)} data-escolher={c.id} className="w-full min-h-[56px] px-3 py-3 flex items-center gap-3 active:bg-surface-alt touch-target">
                  <LinhaEquip c={c} />
                </button>
              </li>
            ))}
            {!filtradas.length && <li>{busca.trim() ? <SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} /> : <PrimeiraVez compacto frase="Nenhuma condensadora neste local." />}</li>}
          </ul>
          <button type="button" onClick={() => { setEscolher(false); setBusca(""); }} className={BOTAO}>Fechar</button>
        </section>
      )}

      {/* g3-29: as fotos antes dos dados — o "Salvar" fica no fim e é só dos dados (as fotos já sobem ao tirar) */}
      {pode.ligar && <FotosDaExterna dono={ligada ?? e} donoId={e.ligadaAId ?? e.id} marca={marca} gravar={gravar} />}

      {comDados && (
        <section className="space-y-2" data-externa-dados>
          <h3 className={TITULO_GRUPO}>Dados da unidade externa</h3>
          {/* A24/A30 (só sugere): o que o técnico sugeriu e o escritório ainda não conferiu; o cadastro não mudou */}
          {sugerida.length > 0 && (
            <div className={cn(CARTAO, "p-3 space-y-1.5")} data-externa-sugerida>
              {/* g3-28: texto neutro (o âmbar é Atenção) */}
              <p className="text-sm text-ink-muted">Sugestão enviada, aguardando o escritório</p>
              <ul className="space-y-0.5">
                {sugerida.map((l) => <li key={l.campo} className="text-sm text-ink break-words" data-sugerido={l.campo}><span className="text-ink-muted">{l.rotulo}:</span> {l.valor}</li>)}
              </ul>
            </div>
          )}
          <div className={cn(CARTAO, "p-3 space-y-3")}>
            <CamposDaExterna form={form} onChange={setForm} locais={config.locaisExterna ?? []} />
            <button type="button" disabled={salvando || !Object.keys(mudancas).length} onClick={() => void salvar()} data-salvar-externa className={BOTAO_PRIMARIO}>
              {config.corrigirEquipamento === "SUGERE" ? "Sugerir" : "Salvar"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function LigarEvaporadoras({ cond, lista, x, registrar, endereco }: { cond: EquipamentoInfo; lista: EquipamentoInfo[]; x: ExecucaoTela; registrar: Registrar; endereco?: string | null }) {
  const gravar = useGravarExterna(x, registrar);
  const ligadas = internasLigadas(cond.id, lista);
  const sugeridas = sugerirEvaporadoras(cond, lista);
  const idsSugeridos = new Set(sugeridas.map((s) => s.equipamento.id));
  const outras = evaporadorasParaLigar(lista, cond.id).filter((e) => e.ligadaAId !== cond.id && !idsSugeridos.has(e.id));
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const filtradas = outras.filter((e) => equipamentoBateBusca(e, busca));
  const sala = tituloNaLista(cond);
  const nomeDe = (id: string | null | undefined) => { const c = id ? lista.find((q) => q.id === id) : null; return c ? tituloNaLista(c) : "outra condensadora"; };
  const marca = { osNumero: x.os.numero, endereco: endereco ?? null };

  async function ligar(ids: string[]) {
    if (!ids.length) return;
    const antes = new Map(ids.map((id) => [id, lista.find((q) => q.id === id)?.ligadaAId ?? null] as const));
    setMarcadas(new Set());
    await gravar.ligar(ids, cond.id, antes, ids.length === 1 ? `Ligada a ${sala}` : `${ids.length} ligadas a ${sala}`);
  }
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-4" data-tela-ligar-evaporadoras={cond.id}>
      <div className={cn(CARTAO, "p-3")} data-condensadora><LinhaEquip c={cond} /></div>

      <section className="space-y-2" data-evaporadoras-ligadas>
        <h3 className={cn(TITULO_GRUPO, "flex items-baseline justify-between gap-2")}>
          <span>Ligadas</span>{ligadas.length > 0 && <span className="tabular-nums text-ink" data-contagem>{ligadas.length}</span>}
        </h3>
        {ligadas.length ? (
          <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")}>
            {ligadas.map((e) => (
              <li key={e.id} className="px-3 py-3 flex items-center gap-3" data-ligada={e.id}>
                <LinhaEquip c={e} />
                <button type="button" onClick={() => void gravar.ligar([e.id], null, new Map([[e.id, cond.id]]), textoLigacao(null))} data-desligar={e.id}
                  className="shrink-0 min-h-[44px] rounded-card border border-surface-border bg-white px-3 text-sm font-semibold text-ink touch-target">Desligar</button>
              </li>
            ))}
          </ul>
        ) : <div className={CARTAO}><PrimeiraVez compacto frase="Nenhuma evaporadora ligada." /></div>}
      </section>

      {sugeridas.length > 0 && (
        <section className="space-y-2" data-evaporadoras-sugeridas>
          <h3 className={TITULO_GRUPO}>Sugeridas</h3>
          <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")}>
            {sugeridas.map((s) => (
              <li key={s.equipamento.id} className="px-3 py-3 flex items-center gap-3" data-sugerida={s.equipamento.id}>
                <LinhaEquip c={s.equipamento} extra={<span className={cn("block pt-0.5", LEGENDA)}>{s.motivo}</span>} />
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void ligar(sugeridas.map((s) => s.equipamento.id))} data-ligar-sugeridas className={BOTAO_PRIMARIO}>
            <Link2 className="w-5 h-5" aria-hidden /> {sugeridas.length === 1 ? "Ligar a sugerida" : `Ligar as ${sugeridas.length} sugeridas`}
          </button>
        </section>
      )}

      {outras.length > 0 && (
        <section className="space-y-2" data-evaporadoras-outras>
          <h3 className={TITULO_GRUPO}>{sugeridas.length ? "Outras evaporadoras" : "Evaporadoras deste local"}</h3>
          {outras.length > 5 && (
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-subtle" aria-hidden />
              <input value={busca} onChange={(ev) => setBusca(ev.target.value)} type="search" aria-label="Pesquisar evaporadora" data-busca-evaporadora className={cn(campo, "pl-10")} placeholder="Sala, marca, série" />
            </label>
          )}
          <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")}>
            {filtradas.map((e) => {
              const marcada = marcadas.has(e.id);
              return (
                <li key={e.id}>
                  <button type="button" role="checkbox" aria-checked={marcada} onClick={() => alternar(e.id)} data-marcar-evaporadora={e.id}
                    className="w-full min-h-[56px] px-3 py-3 flex items-center gap-3 active:bg-surface-alt touch-target">
                    <span className={cn("shrink-0 w-6 h-6 rounded border-2 inline-flex items-center justify-center", marcada ? "bg-primary-600 border-primary-600 text-white" : "border-surface-border bg-white")} aria-hidden>
                      {marcada && <Check className="w-4 h-4" />}
                    </span>
                    <LinhaEquip c={e} extra={e.ligadaAId ? <span className={cn("block pt-0.5", LEGENDA)} data-ja-ligada>Ligada a {nomeDe(e.ligadaAId)}</span> : null} />
                  </button>
                </li>
              );
            })}
            {!filtradas.length && <li>{busca.trim() ? <SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} /> : <PrimeiraVez compacto frase="Nenhuma evaporadora neste local." />}</li>}
          </ul>
          <button type="button" disabled={!marcadas.size} onClick={() => void ligar([...marcadas])} data-ligar-marcadas className={BOTAO_PRIMARIO}>
            <Link2 className="w-5 h-5" aria-hidden /> {marcadas.size ? `Ligar (${marcadas.size})` : "Ligar"}
          </button>
        </section>
      )}

      <FotosDaExterna dono={cond} donoId={cond.id} marca={marca} gravar={gravar} />
    </div>
  );
}

/** As fotos da unidade externa (até 5), guardadas em quem a tem: a condensadora ligada, ou o próprio equipamento */
function FotosDaExterna({ dono, donoId, marca, gravar }: {
  dono: EquipamentoInfo; donoId: string; marca: { osNumero: string; endereco: string | null }; gravar: ReturnType<typeof useGravarExterna>;
}) {
  const fotos = dono.id === donoId ? fotosDaExterna(dono) : [];
  return (
    <section className="space-y-2" data-fotos-externa={donoId}>
      <h3 className={cn(TITULO_GRUPO, "flex items-baseline justify-between gap-2")}>
        <span>Fotos da unidade externa</span><span className="tabular-nums text-ink" data-contagem-fotos>{fotos.length} de {MAX_FOTOS_EXTERNA}</span>
      </h3>
      <div className={cn(CARTAO, "p-3 space-y-3")}>
        {fotos.length > 0 && (
          <div className="flex flex-wrap gap-3" data-lista-fotos-externa>
            {fotos.map((f, i) => (
              <Miniatura key={f.clientId ?? f.src} src={f.src} alt={`foto ${i + 1} da unidade externa`} pendente={f.pendente}
                onRemover={f.pendente ? () => void gravar.tirarFoto(f) : undefined} />
            ))}
          </div>
        )}
        {fotos.length < MAX_FOTOS_EXTERNA
          ? <BotaoFoto onde="cadastro" rotulo="Foto da unidade externa" marca={marca} onFoto={(d) => gravar.foto(donoId, d)} className="w-full min-h-[52px] text-base" />
          : <p className="text-sm text-ink-muted" data-limite-fotos-externa>Limite de {MAX_FOTOS_EXTERNA} fotos.</p>}
      </div>
    </section>
  );
}
