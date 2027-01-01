"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Fan, ImageOff, Loader2, Pencil, QrCode, ScanLine, Tag } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { TelaInterna } from "@/components/tecnico/tela-interna";
import { BARRA_DIVIDIDA, CARTAO, LEGENDA, TITULO_GRUPO } from "@/components/tecnico/grade";
import { PartesDoEquipamento } from "@/components/tecnico/os-moldura";
import { AvisoInativo } from "@/components/tecnico/aviso-inativo";
import { SeloGarantia } from "@/components/tecnico/garantia";
import { BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { donoDaExterna, fotosDaExterna } from "@/lib/tecnico/unidade-externa";
import { ComentariosDaOs } from "@/components/tecnico/comentarios";
import { FolhaCorrigirEquipamento } from "@/components/tecnico/corrigir-equipamento";
import { LeitorEtiqueta } from "@/components/tecnico/leitor-etiqueta";
import { LinhaAtendimento } from "@/components/tecnico/qr-equipamento";
import { ScannerQR } from "@/components/os/scanner-qr";
import { ManuaisDoEquipamento } from "@/components/tecnico/manuais-equipamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useTecnico } from "@/components/tecnico/contexto";
import { cadastroNoAparelho } from "@/lib/tecnico/permissao-equipamento";
import {
  MSG_QR_GUARDADO, MSG_QR_SEM_SINAL, ROTULO_COLAR_QR, ROTULO_QR_GUARDADO, ROTULO_SEM_QR, msgQrColado, podeColarQr, recusaSemSinal, semQrNoAparelho, urlColarQr,
} from "@/lib/tecnico/qr-na-ficha";
import { usePassarEtiqueta } from "@/components/tecnico/etiqueta-inativo";
import { ativosParaEtiqueta, etiquetaAtual, etiquetaInativaDoQr, perguntaPassar } from "@/lib/tecnico/etiqueta-inativo";
import { perguntaVincular } from "@/lib/qrcodes/etiqueta-lida";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { linhaDoEquipamento } from "@/lib/tecnico/equipamento-na-lista";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import {
  alvoDoQrGrande, blocoUnidadeExterna, dataCurtaFicha, faltando, idadeDoEquipamento, linhasDadosTecnicos, numeroBR, rotuloPendencia, seloPmoc,
  textoCorrigir, textoQuantidade, type FichaRetrato, type LinhaFicha, type PendenciaFicha,
} from "@/lib/tecnico/ficha-equipamento";
import type { EquipamentoInfo, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { PrimeiraVez } from "@/components/ui/sem-dado";

type QrDoEquipamento = { tokenPublico?: string | null; codigo?: string | null } | null;

/** Cor só para estado: Parado em vermelho (travado), Atenção em âmbar; o resto em texto normal */
const TOM_PENDENCIA: Record<string, string> = { PARADO: "text-atrasado-texto", ATENCAO: "text-atencao-texto" };
const BOTAO_RODAPE = "flex-1 min-w-0 min-h-[56px] inline-flex flex-col items-center justify-center gap-0.5 px-2 text-sm font-semibold text-primary-700 active:bg-primary-50 touch-target";

/**
 * Item 7 (2ª rodada, A14+A32) — a FICHA do equipamento, em tela cheia, aberta pelo nome no topo do equipamento (T3).
 * De cima para baixo: a foto do cadastro (sem foto: o ícone e "Adicionar foto"), a sala em letra grande, os selos
 * (garantia, PMOC, idade), as pendências abertas, os últimos atendimentos, a última medição de cada item, as peças
 * trocadas, a unidade externa inteira e os dados técnicos (o campo vazio aparece como "falta", e a série que falta tem
 * o "Ler etiqueta"). No rodapé: Corrigir (a mensagem ao escritório pela conversa da OS), Unidade externa (a ficha da
 * condensadora, quando o aparelho a conhece) e o QR grande (sem QR, a TAG).
 *
 * Tudo vem do aparelho (o retrato da OS do dia e a fila): abre sem sinal. O histórico só com "Equipamentos ›
 * Visualizar"; o valor das peças só com "Esconder valores" desligado (o servidor nem manda). As ações (foto, ler
 * etiqueta, corrigir) só com a OS aberta para gravar; sem `x`/`registrar`, a ficha é só leitura.
 * P-11 (g3-35): equipamento sem QR mostra "Sem QR"; com a permissão de vincular QR (lib/tecnico/qr-na-ficha), "Colar
 * etiqueta QR" lê a etiqueta e liga o QR a ele: com sinal, a resposta vem na hora; sem sinal, vai para a fila. A que
 * ainda não existe pergunta antes de criar.
 */
/** Sinal fraco: o técnico não espera a gravação mais que isto */
const PRAZO_COLAR_MS = 15_000;

export function TelaFichaEquipamento({ e, qr, conhecidos = [], fichas, x, r, registrar, endereco, onFechar }: {
  e: EquipamentoInfo;
  /** O código do QR do equipamento aberto (como na tela do equipamento) */
  qr?: string | null;
  /** T3 (17): os equipamentos da unidade e da OS (a condensadora e as internas) */
  conhecidos?: readonly EquipamentoInfo[];
  /** O que o retrato da OS traz para a ficha de cada equipamento (ausente = retrato antigo: só o cadastro) */
  fichas?: Record<string, FichaRetrato> | null;
  x?: ExecucaoTela; r?: RetratoAtividade; registrar?: (ops: NovaOperacao[]) => Promise<void>; endereco?: string | null;
  onFechar: () => void;
}) {
  const { config, usuario, motor } = useTecnico();
  const { pode } = usePermissoes();
  // A ficha da condensadora abre por cima da do equipamento (o voltar volta para ela)
  const [pilha, setPilha] = useState<string[]>([e.id]);
  const atualId = pilha[pilha.length - 1];
  const daOs = x?.equipamentos.find((q) => q.equipamento.id === atualId)?.equipamento;
  const atual: EquipamentoInfo = atualId === e.id ? e : daOs ?? conhecidos.find((c) => c.id === atualId) ?? e;
  const ficha = fichas?.[atual.id] ?? null;
  // P-11: o QR colado agora (até o retrato novo chegar, a ficha já mostra o código)
  const [colados, setColados] = useState<Record<string, { codigo: string; tokenPublico: string }>>({});
  const qrAtual: QrDoEquipamento = colados[atual.id] ?? (r && etiquetaAtual(r, x?.etiquetasPassadas, atual.id)) ?? (atual.id === e.id && qr ? { codigo: qr } : null);
  const linha = linhaDoEquipamento(atual);
  const tecnicos = linhasDadosTecnicos(atual, ficha, qrAtual?.codigo ?? null);
  const externa = blocoUnidadeExterna(atual, conhecidos);
  const fotosExterna = fotosDaExterna(donoDaExterna(atual, conhecidos).dono);
  // g3-32: a condensadora é a unidade externa: as evaporadoras que o aparelho conhece ligadas a ela
  const ehExterna = ehUnidadeExterna({ chave: atual.tipoChave ?? null, nome: atual.tipo?.nome });
  const evaporadoras = ehExterna
    ? [...new Map(conhecidos.filter((c) => c.ligadaAId === atual.id && c.id !== atual.id).map((c) => [c.id, c])).values()] : [];
  // Sem dado de externa dela mesma (só a linha "Unidades internas", ou nada): a lista das evaporadoras no lugar
  const verEvaporadoras = ehExterna && !fotosExterna.length && externa.linhas.every((l) => l.chave === "internas") && (evaporadoras.length > 0 || externa.vazio);
  const idade = ficha ? idadeDoEquipamento(ficha.tecnicos) : null;
  const pmoc = seloPmoc(ficha?.pmoc);

  // As ações gravam na OS: só no equipamento DESTA OS, com ela aberta para gravar
  const naOs = !!x?.equipamentos.some((q) => q.equipamento.id === atual.id);
  const gravaOs = usuario.podeGravar !== false;
  const podeGravar = !!x && !!registrar && gravaOs && naOs && !x.bloqueada;
  // "Corrigir" é uma mensagem na conversa da OS: vale também com a atividade concluída (como o chat), para quem escreve
  // no chat (OS › Editar ou OS › Concluir)
  // A24 (item 11): a empresa com a correção desligada (`correcao: null`, modo NAO) não tem o Corrigir; ligada, com a OS
  // aberta para gravar, ele abre a folha da correção (tipo, sala, setor, marca, modelo, capacidade, série). Retrato
  // antigo: a conversa
  const podeCorrigir = !!x && !!registrar && gravaOs && r?.correcao !== null;
  const folhaCorrigir = podeGravar && !!r?.correcao && atual.marca !== undefined;
  // P-05: a foto do cadastro e a etiqueta são do cadastro em campo (a empresa liga e o perfil tem Equipamentos › Criar)
  const cadastroEmCampo = cadastroNoAparelho(config, usuario) && r?.modulos?.equipamentos !== false;
  const podeFoto = podeGravar && cadastroEmCampo && !!ficha;
  const podeLerEtiqueta = podeGravar && !!r && cadastroEmCampo && faltando(tecnicos).includes("serie");
  // P-11 (g3-35): "Sem QR" e, com a permissão de vincular QR no escritório, "Colar etiqueta QR"
  const semQr = !qrAtual && semQrNoAparelho(r, atual.id);
  const podeColar = podeColarQr({ semQr, podeGravar, modulos: r?.modulos, permissao: { editar: pode("equipamentos", "editar"), criar: pode("equipamentos", "criar") } });

  // 24/12: a etiqueta colada sem sinal, ainda no aparelho
  const qrGuardado = semQr && !!(daOs ?? atual).etiquetaColada;

  const [corrigir, setCorrigir] = useState<false | "folha" | "conversa">(false);
  const [qrGrande, setQrGrande] = useState(false);
  const [manual, setManual] = useState(false);
  const [leitor, setLeitor] = useState(false);
  const [leitorQr, setLeitorQr] = useState(false);
  const [colandoQr, setColandoQr] = useState(false);
  const [erroQr, setErroQr] = useState<string | null>(null);
  // A24 (item 11): a correção feita neste aparelho (com conferência, os dados novos já estão na tela) e a sugestão ainda
  // à espera do escritório (deste aparelho, ou a que o retrato trouxe de equipamento_alteracoes_campo)
  const corr = atual.correcaoLocal ?? null;
  const situacaoCorrecao = corr?.modo === "CONFERENCIA" && corr.campos.length ? { tipo: "corrigida", texto: `Corrigido neste celular: ${corr.campos.join(", ")}` }
    : corr?.modo === "SUGERE" || (ficha?.sugestoesPendentes ?? 0) > 0 ? { tipo: "sugerida", texto: "Correção sugerida, aguardando o escritório" } : null;
  const alvoQr = alvoDoQrGrande(qrAtual, atual.tag, typeof window === "undefined" ? "" : window.location.origin);

  const fechar = () => (pilha.length > 1 ? setPilha((p) => p.slice(0, -1)) : onFechar());
  const foto = async (dataUrl: string) => {
    if (!registrar || !x) return;
    await registrar([{ tipo: "fotoCadastroEquipamento", atividadeId: x.atividade.id, equipamentoId: atual.id, dados: { dataUrl } } as NovaOperacao]);
    toast("Foto guardada no cadastro.");
  };
  // O motivo da recusa nasce atrás do rodapé: a tela rola até ele
  const avisoQr = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (erroQr) avisoQr.current?.scrollIntoView?.({ block: "center" }); }, [erroQr]);
  const passar = usePassarEtiqueta(x?.atividade.id ?? "", registrar);
  const abrirColarQr = () => { setErroQr(null); setLeitorQr(true); };
  // Com sinal, o servidor responde na hora (outro equipamento, cancelada); a etiqueta que não existe pergunta e cria.
  // Sem sinal (ou com sinal fraco, passado o prazo), o aparelho confere o que sabe, pergunta e guarda na fila: se a
  // gravação já tinha chegado, a mesma etiqueta no mesmo equipamento não duplica
  const colarQr = async (valor: string) => {
    setLeitorQr(false);
    if (!x || !registrar) return;
    const id = atual.id, atividadeId = x.atividade.id;
    // 31/12: a etiqueta está num cadastro inativo deste local (o cadastro em dobro): passa para este, confirmado
    const inativa = r && etiquetaInativaDoQr(r, x.etiquetasPassadas, valor);
    if (inativa && ativosParaEtiqueta(r, inativa).some((q) => q.id === id)) {
      if (!(await confirmar(perguntaPassar(inativa, atual.titulo, null)))) return;
      setColandoQr(true); setErroQr(null);
      try { setErroQr(await passar(inativa, atual, valor, null)); } catch { /* sem espaço no aparelho: o app já avisou */ } finally { setColandoQr(false); }
      return;
    }
    const perguntar = () => confirmar(perguntaVincular(atual.titulo));
    const enviar = async (criar: boolean) => {
      const resp = await buscarComPrazo(urlColarQr(id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atividadeId, valor, ...(criar && { criar }) }) }, PRAZO_COLAR_MS);
      return { ok: resp.ok, d: await resp.json().catch(() => null) };
    };
    let confirmada = false;
    setColandoQr(true); setErroQr(null);
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("sem sinal");
      let { ok, d } = await enviar(false);
      if (!ok && d?.perguntar) {
        if (!(await perguntar())) return;
        confirmada = true;
        ({ ok, d } = await enviar(true));
      }
      if (!ok || !d?.codigo) { setErroQr(d?.erro ?? MSG_QR_SEM_SINAL); return; }
      setColados((c) => ({ ...c, [id]: { codigo: d.codigo, tokenPublico: d.tokenPublico } }));
      toast(msgQrColado(d.codigo));
      // O retrato novo traz o QR na lista da unidade (o resto do app passa a reconhecer a etiqueta)
      void motor?.baixarRetrato(atividadeId);
    } catch {
      const recusa = recusaSemSinal(r, x.equipamentos.map((q) => q.equipamento), id, valor);
      if (recusa) { setErroQr(recusa); return; }
      if (!confirmada && !(await perguntar())) return;
      await registrar([{ tipo: "colarEtiquetaQr", atividadeId, equipamentoId: id, dados: { valor } }]);
      toast(MSG_QR_GUARDADO, "info");
    } finally { setColandoQr(false); }
  };

  // Frivo IA › manuais: a consulta ao manual da marca e do modelo (sem o módulo, some; precisa de sinal)
  const temManual = r?.modulos?.frivoIa !== false;
  const rodape = (
    <div className={BARRA_DIVIDIDA} data-rodape-ficha>
      {temManual && (
        <button type="button" onClick={() => setManual(true)} className={BOTAO_RODAPE} data-ficha-manual>
          <BookOpen className="w-5 h-5" aria-hidden /> Manual
        </button>
      )}
      {podeCorrigir && (
        <button type="button" onClick={() => setCorrigir(folhaCorrigir ? "folha" : "conversa")} className={BOTAO_RODAPE} data-ficha-corrigir>
          <Pencil className="w-5 h-5" aria-hidden /> Corrigir
        </button>
      )}
      {externa.condensadora && externa.condensadora !== atual.id && (
        <button type="button" onClick={() => setPilha((p) => [...p, externa.condensadora!])} className={BOTAO_RODAPE} data-ficha-abrir-externa>
          <Fan className="w-5 h-5" aria-hidden /> Unidade externa
        </button>
      )}
      {alvoQr && (
        <button type="button" onClick={() => setQrGrande(true)} className={BOTAO_RODAPE} data-ficha-qr-grande={alvoQr.tipo}>
          {/* g3-34: o ícone de etiqueta quando é a TAG */}
          {alvoQr.tipo === "qr" ? <><QrCode className="w-5 h-5" aria-hidden /> QR</> : <><Tag className="w-5 h-5" aria-hidden /> TAG</>}
        </button>
      )}
    </div>
  );
  const temRodape = temManual || podeCorrigir || (!!externa.condensadora && externa.condensadora !== atual.id) || !!alvoQr;

  return (
    <>
      <TelaInterna aberto titulo="Ficha do equipamento" voltar={pilha.length > 1 ? "a ficha anterior" : "o equipamento"} onFechar={fechar} rodape={temRodape ? rodape : undefined}>
        <div className="space-y-4" data-ficha-equipamento={atual.id}>
          <FotoDoCadastro key={atual.id} servidor={ficha?.foto ?? null} conhecida={!!ficha} local={atual.fotoCadastroLocal ?? null} sala={linha.sala} podeAdicionar={podeFoto} onFoto={foto}
            marca={x ? { osNumero: x.os.numero, endereco: endereco ?? null } : undefined} />

          <div className="space-y-4" data-ficha-leitura={atual.id}>
            <header className="space-y-1" data-ficha-topo>
              <h2 className="text-2xl font-bold text-ink leading-tight break-words" data-ficha-sala>{linha.sala}</h2>
              <p className="text-sm text-ink-muted break-words" data-ficha-ident><PartesDoEquipamento l={linha} qr={qrAtual?.codigo ?? null} classeTag="text-ink" /></p>
              <AvisoInativo ativo={atual.ativo} />
              {(atual.garantiaAte || pmoc || idade) && (
                <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm" data-ficha-selos>
                  <SeloGarantia fim={atual.garantiaAte} avisoDias={atual.garantiaAvisoDias} texto />
                  {pmoc && <span className="text-ink" data-selo="pmoc" title={ficha?.pmoc?.nome}>{pmoc}</span>}
                  {idade && <span className="text-ink" data-selo="idade" title={idade.base}><span className="text-ink-muted">Idade</span> {idade.texto}</span>}
                </p>
              )}
              {situacaoCorrecao && <p className={cn("pt-1", LEGENDA)} data-ficha-correcao={situacaoCorrecao.tipo}>{situacaoCorrecao.texto}</p>}
            </header>

            {ficha?.historico && (
              <>
                <Grupo titulo="Pendências abertas" contagem={ficha.pendencias.length} dado="pendencias" vazio="Nenhuma pendência aberta.">
                  {ficha.pendencias.map((p) => <LinhaPendencia key={p.id} p={p} />)}
                </Grupo>
                <section className="space-y-2" data-ficha-atendimentos>
                  <h3 className={TITULO_GRUPO}>Últimos atendimentos</h3>
                  {ficha.atendimentos.length
                    ? <ul className="space-y-2">{ficha.atendimentos.map((h) => <LinhaAtendimento key={h.chave} h={h} />)}</ul>
                    : <div className={CARTAO}><PrimeiraVez compacto frase="Nenhum atendimento anterior." /></div>}
                </section>
                {ficha.medicoes.length > 0 && (
                  <Grupo titulo="Últimas medições" dado="medicoes">
                    {ficha.medicoes.map((m) => (
                      <li key={m.itemId} className="flex items-baseline justify-between gap-3 px-3 py-2.5" data-ficha-medicao={m.itemId}>
                        <span className="min-w-0 text-sm text-ink break-words">{m.texto}</span>
                        <span className="shrink-0 text-right">
                          <span className="block text-base font-semibold text-ink tabular-nums whitespace-nowrap">{numeroBR(m.valor)}{m.unidade ? ` ${m.unidade}` : ""}</span>
                          <span className={cn("block", LEGENDA)}>{dataCurtaFicha(m.data)}</span>
                        </span>
                      </li>
                    ))}
                  </Grupo>
                )}
                {ficha.pecas.length > 0 && (
                  <Grupo titulo="Peças trocadas" dado="pecas">
                    {ficha.pecas.map((p) => (
                      <li key={p.chave} className="flex items-start justify-between gap-3 px-3 py-2.5" data-ficha-peca>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink break-words">{p.descricao}</span>
                          <span className={cn("flex flex-wrap gap-x-3", LEGENDA)}>
                            <span className="tabular-nums whitespace-nowrap">{textoQuantidade(p)}</span>
                            <span className="whitespace-nowrap">{p.osNumero}</span>
                            <span className="tabular-nums">{dataCurtaFicha(p.data)}</span>
                          </span>
                        </span>
                        {!config.esconderValores && typeof p.valor === "number" && (
                          <span className="shrink-0 text-sm font-semibold text-ink tabular-nums" data-ficha-peca-valor>{formatarMoeda(p.valor)}</span>
                        )}
                      </li>
                    ))}
                  </Grupo>
                )}
              </>
            )}

            <section className="space-y-2" data-ficha-externa>
              {/* g3-32: a condensadora (ela É a unidade externa) mostra as evaporadoras ligadas a ela */}
              <h3 className={TITULO_GRUPO}>{verEvaporadoras ? "Evaporadoras ligadas" : "Unidade externa"}</h3>
              {verEvaporadoras
                ? (evaporadoras.length
                  ? <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")} data-ficha-evaporadoras={evaporadoras.length}>
                    {evaporadoras.map((v) => {
                      const l = linhaDoEquipamento(v);
                      return <li key={v.id} className="px-3 py-2.5" data-ficha-evaporadora={v.id}><p className="text-base font-semibold text-ink break-words">{l.sala}</p><p className="text-sm text-ink-muted break-words"><PartesDoEquipamento l={l} /></p></li>;
                    })}
                  </ul>
                  : <div className={CARTAO}><PrimeiraVez compacto frase="Nenhuma evaporadora ligada." data-ficha-sem-evaporadora /></div>)
                : externa.vazio && !fotosExterna.length
                ? <div className={CARTAO}><PrimeiraVez compacto frase="Nenhuma unidade externa cadastrada." data-ficha-sem-externa /></div>
                : !externa.vazio && <Linhas linhas={externa.linhas} />}
              {/* Item 12 (A30): as fotos da unidade externa (o aparelho e onde fica) — as da condensadora ligada, ou as dele */}
              {fotosExterna.length > 0 && (
                <div className={cn(CARTAO, "p-3 flex flex-wrap gap-3")} data-ficha-externa-fotos={fotosExterna.length}>
                  {fotosExterna.map((f, i) => <Miniatura key={f.clientId ?? f.src} src={f.src} alt={`foto ${i + 1} da unidade externa`} pendente={f.pendente} />)}
                </div>
              )}
            </section>

            <section className="space-y-2" data-ficha-tecnicos>
              <h3 className={TITULO_GRUPO}>Dados técnicos</h3>
              <Linhas linhas={tecnicos} juntarFaltas />
              {qrGuardado && (
                <p className={cn(CARTAO, "min-h-[56px] flex items-center gap-2 px-3 py-2 text-sm text-ink")} data-ficha-qr-guardado>
                  <QrCode className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />{ROTULO_QR_GUARDADO}
                </p>
              )}
              {semQr && !qrGuardado && (
                <div className={cn(CARTAO, "min-h-[56px] flex items-center justify-between gap-3 px-3 py-2")} data-ficha-sem-qr>
                  <p className="flex items-center gap-2 text-sm text-ink-muted min-w-0"><QrCode className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />{ROTULO_SEM_QR}</p>
                  {podeColar && (
                    <button type="button" onClick={abrirColarQr} disabled={colandoQr} data-ficha-colar-qr
                      className="shrink-0 inline-flex items-center justify-center gap-2 rounded-card border border-primary-300 bg-white text-primary-700 font-semibold touch-target active:bg-primary-50 px-3 py-2 text-sm disabled:opacity-60">
                      {colandoQr ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <ScanLine className="w-5 h-5" aria-hidden />} {ROTULO_COLAR_QR}
                    </button>
                  )}
                </div>
              )}
              {semQr && erroQr && <p ref={avisoQr} className="text-sm text-atrasado" role="alert" data-ficha-colar-qr-erro>{erroQr}</p>}
              {podeLerEtiqueta && (
                <button type="button" onClick={() => setLeitor(true)} data-ficha-ler-etiqueta
                  className={cn(CARTAO, "w-full min-h-[52px] inline-flex items-center justify-center gap-2 text-base font-semibold text-primary-700 active:bg-primary-50 touch-target")}>
                  <ScanLine className="w-5 h-5" aria-hidden /> Ler etiqueta
                </button>
              )}
            </section>
          </div>
        </div>
      </TelaInterna>

      {corrigir === "folha" && x && r && registrar && (
        <FolhaCorrigirEquipamento key={atual.id} e={atual} x={x} r={r} registrar={registrar}
          onFechar={() => setCorrigir(false)} onOutroDado={() => setCorrigir("conversa")} />
      )}
      {corrigir === "conversa" && x && registrar && (
        <Modal aberto folha titulo="Corrigir o cadastro" onFechar={() => setCorrigir(false)}>
          <ComentariosDaOs x={x} registrar={registrar} semTitulo textoInicial={textoCorrigir(linha.sala, qrAtual?.codigo, atual.tag)}
            aoEnviar={() => { setCorrigir(false); toast("Enviado ao escritório."); }} />
        </Modal>
      )}
      {manual && (
        <Modal aberto folha titulo="Manual do equipamento" onFechar={() => setManual(false)}>
          <ManuaisDoEquipamento key={atual.id} equipamentoId={atual.id} marca={atual.marca ?? atual.fabricante ?? null} modelo={atual.modelo ?? null}
            podeEnviar={pode("equipamentos", "editar")} semTitulo />
        </Modal>
      )}
      {qrGrande && alvoQr && (
        <Modal aberto titulo={alvoQr.tipo === "qr" ? "QR do equipamento" : "TAG do equipamento"} onFechar={() => setQrGrande(false)}>
          <QrGrande alvo={alvoQr} sala={linha.sala} />
        </Modal>
      )}
      {leitor && x && r && registrar && (
        <LeitorEtiqueta r={r} x={x} endereco={endereco} registrar={registrar} podeCadastrar={false} onFechar={() => setLeitor(false)} onCadastrar={() => setLeitor(false)} />
      )}
      {leitorQr && <ScannerQR titulo={ROTULO_COLAR_QR} onFechar={() => setLeitorQr(false)} onLer={(v) => { void colarQr(v); }} />}
    </>
  );
}

/** A foto do cadastro no topo; sem foto, o ícone e "Adicionar foto" (quem pode cadastrar em campo) */
function FotoDoCadastro({ servidor, conhecida, local, sala, podeAdicionar, onFoto, marca }: {
  /** `conhecida`: o aparelho tem a ficha do servidor (equipamento da OS do dia); sem ela, não dá para dizer "sem foto" */
  servidor: string | null; conhecida: boolean; local: string | null; sala: string; podeAdicionar: boolean; onFoto: (dataUrl: string) => Promise<void>;
  marca?: { osNumero: string; endereco: string | null };
}) {
  const [erro, setFalhou] = useState(false);
  const falhou = erro || !conhecida;
  const src = servidor && !falhou ? servidor : local;
  if (src) {
    return (
      <figure className="relative" data-ficha-foto={servidor && !falhou ? "cadastro" : "aparelho"}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a foto vem da rota do app (cache do aparelho, sem sinal) */}
        <img src={src} alt={`Foto do cadastro: ${sala}`} onError={() => setFalhou(true)} className="w-full aspect-[4/3] object-cover rounded-card border border-surface-border bg-surface-alt" />
        {!(servidor && !falhou) && <figcaption className={cn("pt-1", LEGENDA)} data-foto-no-aparelho>No celular, sem envio</figcaption>}
      </figure>
    );
  }
  return (
    // g3-31: sem foto, uma linha (o quadro 4:3 só com foto): o nome do equipamento fica na primeira dobra
    <div className={cn(CARTAO, "min-h-[56px] flex items-center justify-between gap-3 px-3 py-2")} data-ficha-sem-foto={falhou ? "nao-baixada" : "sem-foto"}>
      <p className="flex items-center gap-2 text-sm text-ink-muted min-w-0"><ImageOff className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />{falhou ? "Foto não baixada neste celular" : "Sem foto no cadastro"}</p>
      {podeAdicionar && !falhou && <BotaoFoto onde="ficha" rotulo="Adicionar foto" marca={marca} onFoto={onFoto} />}
    </div>
  );
}

function Grupo({ titulo, contagem, dado, vazio, children }: { titulo: string; contagem?: number; dado: string; vazio?: string; children: React.ReactNode }) {
  const lista = Array.isArray(children) ? children : [children];
  const tem = lista.some(Boolean);
  return (
    <section className="space-y-2" {...{ [`data-ficha-${dado}`]: "" }}>
      <h3 className={cn(TITULO_GRUPO, "flex items-baseline justify-between gap-2")}>
        <span>{titulo}</span>
        {contagem !== undefined && contagem > 0 && <span className="tabular-nums text-ink" data-contagem>{contagem}</span>}
      </h3>
      {tem
        ? <ul className={cn(CARTAO, "divide-y divide-surface-border overflow-hidden")}>{children}</ul>
        : vazio ? <p className={cn(CARTAO, "p-3 text-sm text-ink-muted")}>{vazio}</p> : null}
    </section>
  );
}

function LinhaPendencia({ p }: { p: PendenciaFicha }) {
  const tom = (p.tipo && TOM_PENDENCIA[p.tipo]) || "text-ink";
  return (
    <li className="px-3 py-2.5 space-y-0.5" data-ficha-pendencia={p.tipo ?? "PMOC"}>
      <p className="flex items-baseline justify-between gap-3">
        <span className={cn("text-sm font-semibold", tom)}>{rotuloPendencia(p)}</span>
        <span className={cn("shrink-0 tabular-nums", LEGENDA)}>{dataCurtaFicha(p.data)}</span>
      </p>
      <p className="text-sm text-ink break-words">{p.descricao}</p>
    </li>
  );
}

/**
 * Rótulo e valor, uma linha por dado (o que falta, "falta" apagado). g3-33: `juntarFaltas` — só as linhas preenchidas
 * e, no fim, UMA linha com o que falta ("Falta: potência, instalação"), em vez de várias linhas seguidas com "falta".
 */
function Linhas({ linhas, juntarFaltas }: { linhas: LinhaFicha[]; juntarFaltas?: boolean }) {
  const faltam = juntarFaltas ? linhas.filter((l) => l.falta) : [];
  const vistas = juntarFaltas ? linhas.filter((l) => !l.falta) : linhas;
  return (
    <dl className={cn(CARTAO, "divide-y divide-surface-border px-3")}>
      {vistas.map((l) => (
        <div key={l.chave} className="flex items-baseline justify-between gap-3 py-2.5" data-ficha-linha={l.chave} data-falta={l.falta || undefined}>
          <dt className="text-sm text-ink-muted shrink-0">{l.rotulo}</dt>
          <dd className={cn("text-base text-right min-w-0 break-words", l.falta ? "text-ink-subtle" : "text-ink")}>{l.valor}</dd>
        </div>
      ))}
      {faltam.length > 0 && (
        <div className="flex items-baseline justify-between gap-3 py-2.5" data-ficha-linha="falta" data-faltam={faltam.map((l) => l.chave).join(" ")}>
          <dt className="text-sm text-ink-muted shrink-0">Falta</dt>
          <dd className="text-base text-right min-w-0 break-words text-ink-subtle">{faltam.map((l) => l.rotulo.charAt(0).toLowerCase() + l.rotulo.slice(1)).join(", ")}</dd>
        </div>
      )}
    </dl>
  );
}

/** O QR grande (o mesmo link da etiqueta impressa, desenhado no aparelho: vale sem sinal); sem QR, a TAG grande */
function QrGrande({ alvo, sala }: { alvo: NonNullable<ReturnType<typeof alvoDoQrGrande>>; sala: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const url = alvo.tipo === "qr" ? alvo.url : null;
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    void import("qrcode").then((q) => q.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })).then((s) => { if (vivo) setSvg(s); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [url]);
  return (
    <div className="flex flex-col items-center gap-3 py-2 text-center" data-qr-grande>
      {alvo.tipo === "qr" ? (
        <>
          {/* O SVG sai da biblioteca a partir do link do próprio sistema */}
          <div className="w-full max-w-[300px] aspect-square bg-white [&>svg]:w-full [&>svg]:h-full" data-qr-svg={svg ? "" : undefined} dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
          <p className="text-2xl font-bold text-ink tabular-nums whitespace-nowrap" data-qr-codigo>{alvo.codigo}</p>
        </>
      ) : (
        <p className="text-4xl font-bold text-ink whitespace-nowrap py-6" data-tag-grande>TAG {alvo.tag}</p>
      )}
      <p className="text-base text-ink-muted break-words">{sala}</p>
    </div>
  );
}
