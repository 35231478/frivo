"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BuscaSelect } from "@/components/ui/busca-select";
import { reduzirImagem, FOTO_GALERIA } from "@/lib/imagem-cliente";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { MSG_VIDEO_DESLIGADO, pareceVideo } from "@/lib/portal/video";
import { enviarVideo, novoEnvio, problemaDoVideo } from "@/lib/portal/enviar-video";
import { Siren, Upload, X, Send, Clock, Video } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { URGENCIAS, URGENCIA_INFO, pedeMotivo, type UrgenciaCliente } from "@/lib/portal/chamado-urgencia";
import type { MotivoUrgenciaPortal, PrazoDoLocal, TipoProblemaPortal } from "@/lib/portal/chamado-urgencia-server";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

interface Unidade { id: string; nome: string }
interface Equip { id: string; nome: string; unidadeId: string }
interface Foto { nome: string; tipo: string; tamanho: number; conteudo: string }

/** O mesmo limite da rota (app/api/portal/chamados) */
const FOTOS_POR_CHAMADO = 6;
const avisoDeFotosQueSobraram = (n: number) =>
  `Até ${FOTOS_POR_CHAMADO} fotos por chamado. ${n === 1 ? "1 foto não entrou" : `${n} fotos não entraram`}.`;

export function ChamadoForm({ unidades, equipamentos, tiposProblema, motivos = [], prazos = {}, confirmacoesPendentes = 0, inicial, descricaoInicial, aceitaVideo = false }: {
  unidades: Unidade[]; equipamentos: Equip[]; tiposProblema: TipoProblemaPortal[];
  /** Rodada 2 (C): os motivos de Urgente e Crítico (um toque) */
  motivos?: MotivoUrgenciaPortal[];
  /** Rodada 2 (C): o prazo do contrato por local ("" = sem local), quando o contrato do local é um só */
  prazos?: Record<string, PrazoDoLocal>;
  /** Aberto a partir do equipamento: o local e o equipamento já escolhidos */
  inicial?: { unidadeId: string; equipamentoId?: string };
  /** A empresa pede a confirmação dos serviços antes de um novo chamado e há N pendentes (0 = livre) */
  confirmacoesPendentes?: number;
  /** Aberto a partir de um aviso (o laudo vencido): a descrição do pedido, que a pessoa pode mudar */
  descricaoInicial?: string;
  /** A empresa recebe vídeo (armazenamento de arquivos ligado) */
  aceitaVideo?: boolean;
}) {
  const router = useRouter();
  // Saída de emergência: existe sempre — climatização parada não espera a confirmação de um serviço antigo
  const [emergencia, setEmergencia] = useState(false);
  // Com um local só, ele já vem escolhido (o cliente não precisa escolher o único que existe)
  const [unidadeId, setUnidadeId] = useState(inicial?.unidadeId ?? (unidades.length === 1 ? unidades[0].id : ""));
  const [equipamentoId, setEquipamentoId] = useState(inicial?.equipamentoId ?? "");
  const [tipoProblemaId, setTipoProblemaId] = useState("");
  const [descricao, setDescricao] = useState(descricaoInicial ?? "");
  const [urgencia, setUrgencia] = useState<UrgenciaCliente>("NORMAL");
  // A urgência escolhida pelo cliente vence a sugerida pelo tipo (trocar o tipo depois não desfaz a escolha)
  const [urgenciaEscolhida, setUrgenciaEscolhida] = useState(false);
  const [motivoId, setMotivoId] = useState("");
  const [fotos, setFotos] = useState<Foto[]>([]);
  // O vídeo sobe depois de o chamado existir: se a internet cair no meio, o chamado já está aberto
  const [video, setVideo] = useState<File | null>(null);
  const [andamento, setAndamento] = useState<number | null>(null);
  // ERRO NO CAMPO: descrição curta, foto ilegível, unidade/equipamento recusados pelo servidor: cada um no seu campo
  const erros = useErrosDoFormulario();
  const [enviando, setEnviando] = useState(false);
  const gravando = useRef(false);

  const equipsDaUnidade = useMemo(
    () => (unidadeId ? equipamentos.filter((e) => e.unidadeId === unidadeId) : equipamentos),
    [unidadeId, equipamentos],
  );
  // Sem local escolhido e mais de um local: o nome do local vai junto, para não confundir dois "Split sala 1"
  const nomeDoLocal = useMemo(() => new Map(unidades.map((u) => [u.id, u.nome])), [unidades]);
  const pedeLocal = unidades.length > 1;
  const comLocal = !unidadeId && pedeLocal;

  // PC-01: escolher o equipamento escolhe o local dele (o chamado nunca sai sem local quando o equipamento tem um)
  function escolherEquipamento(id: string) {
    setEquipamentoId(id);
    const doEquip = equipamentos.find((e) => e.id === id)?.unidadeId;
    if (doEquip && doEquip !== unidadeId) setUnidadeId(doEquip);
  }

  const motivosDaUrgencia = motivos.filter((m) => m.nivel === urgencia);
  const doLocal = prazos[unidadeId] ?? prazos[""];
  const prazo = doLocal?.prazos[urgencia] ? { contrato: doLocal.contrato, texto: doLocal.prazos[urgencia]! } : null;

  function escolherTipo(id: string) {
    setTipoProblemaId(id);
    // A urgência sugerida pelo tipo entra marcada enquanto o cliente não escolheu a dele
    const sugerida = tiposProblema.find((t) => t.id === id)?.urgenciaSugerida;
    if (sugerida && !urgenciaEscolhida) { setUrgencia(sugerida); setMotivoId(""); }
  }
  function escolherUrgencia(u: UrgenciaCliente) {
    setUrgencia(u); setUrgenciaEscolhida(true);
    if (!motivos.some((m) => m.id === motivoId && m.nivel === u)) setMotivoId("");
  }

  async function addFotos(files: File[]) {
    if (!files.length) return;
    erros.limpar("fotos");
    const novas: Foto[] = [];
    let vagas = FOTOS_POR_CHAMADO - fotos.length, sobraram = 0;
    for (const f of files) {
      if (pareceVideo(f)) {
        const problema = aceitaVideo ? await problemaDoVideo(f) : MSG_VIDEO_DESLIGADO;
        if (problema) erros.definirCampo("fotos", problema); else setVideo(f);
        continue;
      }
      if (vagas <= 0) { sobraram++; continue; }
      try {
        // Foto do celular sai com vários MB: reduz e recomprime antes de enviar (o servidor limita o tamanho)
        const { imagem } = await reduzirImagem(f, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade);
        novas.push({ nome: f.name, tipo: "image/jpeg", tamanho: imagem.bytes, conteudo: imagem.dataUrl });
        vagas--;
      } catch {
        erros.definirCampo("fotos", `Não foi possível ler a imagem "${f.name}". Envie fotos JPG, PNG ou WEBP.`);
      }
    }
    setFotos((p) => [...p, ...novas].slice(0, FOTOS_POR_CHAMADO));
    if (sobraram) erros.definirCampo("fotos", avisoDeFotosQueSobraram(sobraram));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    // Caçada do portal P-3: o segundo clique (ou Enter) antes de a página do chamado abrir criava outro chamado. A trava
    // em ref vale já no segundo clique, e depois do sucesso o botão continua travado até a navegação
    if (gravando.current) return;
    if (!erros.validar({
      // Varredura 23/12: com mais de um local, o chamado sem local não diz aonde o técnico vai
      ...(pedeLocal && !unidadeId ? { unidadeId: "Escolha o local." } : {}),
      ...(descricao.trim().length < 5 ? { descricao: "Descreva o problema com mais detalhes." } : {}),
    })) return;
    gravando.current = true;
    setEnviando(true);
    let foi = false;
    try {
      const res = await fetch("/api/portal/chamados", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unidadeId: unidadeId || null, equipamentoId: equipamentoId || null, tipoProblemaId: tipoProblemaId || null, descricao: descricao.trim(), urgencia,
          ...(pedeMotivo(urgencia) && motivoId ? { motivoUrgenciaId: motivoId } : {}), fotos, ...(emergencia ? { emergencia: true } : {}),
        }),
      });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível abrir o chamado. Tente de novo."); return; }
      const data = await res.json();
      foi = true;
      if (video) {
        setAndamento(0);
        const falhou = await enviarVideo(data.id, novoEnvio(video), setAndamento, undefined, true).catch(() => MSG_VIDEO_DESLIGADO);
        if (falhou) { router.push(`/portal/chamados/${data.id}?video=faltou`); router.refresh(); return; }
      }
      router.push(`/portal/chamados/${data.id}`);
      router.refresh();
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { if (!foi) { gravando.current = false; setEnviando(false); } }
  }


  if (confirmacoesPendentes > 0 && !emergencia) {
    return (
      <div className="bg-white rounded-card border border-surface-border p-5 space-y-3" data-chamado-bloqueado>
        <p className="text-sm text-ink">
          Confirme {confirmacoesPendentes === 1 ? "o serviço acima" : "os serviços acima"} para abrir um chamado.
        </p>
        <div className="border-t border-surface-border pt-3 space-y-2">
          <p className="text-sm text-ink-muted">Equipamento parado ou risco no local?</p>
          <button type="button" onClick={() => setEmergencia(true)} data-emergencia
            className="inline-flex items-center gap-2 border border-atrasado/30 bg-atrasado-claro text-atrasado-texto font-semibold px-4 py-2.5 rounded-lg hover:brightness-95">
            <Siren className="w-4 h-4" aria-hidden /> É uma emergência: abrir chamado agora
          </button>
        </div>
      </div>
    );
  }

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} onSubmit={enviar} className="space-y-4 bg-white rounded-card border border-surface-border p-5" noValidate>
      {emergencia && (
        <p className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" data-chamado-emergencia>
          <Siren className="w-4 h-4 shrink-0" aria-hidden /> Chamado de emergência. As confirmações continuam pendentes para depois.
        </p>
      )}
      <ResumoDeErros className="py-2 px-3" />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField label="Local" name="unidadeId" valor={unidadeId} required={pedeLocal}>
          {/* Um cliente pode ter muitas unidades e muitos equipamentos: campo com busca */}
          <BuscaSelect
            rotulo="Local" atributos={{ "data-unidade": "" }} placeholder="Selecione"
            value={unidadeId} onChange={(v) => { setUnidadeId(v); setEquipamentoId(""); }}
            options={unidades.map((u) => ({ value: u.id, label: u.nome }))}
          />
        </FormField>
        <FormField label="Equipamento" name="equipamentoId" valor={equipamentoId}>
          <BuscaSelect
            rotulo="Equipamento" atributos={{ "data-equipamento": "" }} placeholder="Selecione (opcional)"
            value={equipamentoId} onChange={escolherEquipamento}
            options={equipsDaUnidade.map((e) => ({ value: e.id, label: comLocal ? `${e.nome} · ${nomeDoLocal.get(e.unidadeId) ?? ""}` : e.nome }))}
          />
        </FormField>
      </div>

      {tiposProblema.length > 0 && (
        <FormField label="Tipo do problema" name="tipoProblemaId">
          <Select value={tipoProblemaId} onChange={(e) => escolherTipo(e.target.value)} className="min-h-[44px] sm:max-w-md" data-tipo-problema>
            <option value="">Selecione</option>
            {tiposProblema.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </Select>
        </FormField>
      )}

      {/* Urgência com critério (rodada 2): três opções com a definição à vista; Urgente e Crítico pedem um motivo
          (um toque, não trava) e mostram o prazo do contrato, quando ele promete */}
      <fieldset className="space-y-2" data-urgencia>
        <legend className="text-sm font-medium text-ink mb-1">Urgência</legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Urgência">
          {URGENCIAS.map((u) => (
            // PC2-02: o (i) fica no meio do cartão e não passa o clique ao rótulo; na captura, qualquer ponto do cartão
            // escolhe a opção (o (i) segue abrindo a definição)
            <label key={u} data-urgencia-opcao={u} onClickCapture={() => { if (urgencia !== u) escolherUrgencia(u); }}
              className={cn("flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors min-h-[44px]",
                urgencia === u ? (u === "NORMAL" ? "border-acento bg-acento-claro" : u === "URGENTE" ? "border-atencao bg-atencao-claro" : "border-atrasado bg-atrasado-claro") : "border-surface-border hover:bg-surface-page")}>
              <input type="radio" name="urgencia" value={u} checked={urgencia === u} onChange={() => escolherUrgencia(u)} className="mt-0.5 accent-acento" />
              {/* O rótulo no cartão; a definição na (i), para o formulário caber na dobra do celular */}
              <span className="min-w-0 text-sm font-semibold text-ink">
                {URGENCIA_INFO[u].rotulo}
                <Dica texto={URGENCIA_INFO[u].definicao} rotulo={URGENCIA_INFO[u].rotulo} className="ml-1 align-middle" />
              </span>
            </label>
          ))}
        </div>
        {pedeMotivo(urgencia) && motivosDaUrgencia.length > 0 && (
          <div data-motivos-urgencia>
            <p className="text-xs text-ink-muted mb-1.5">Motivo</p>
            <div className="flex flex-wrap gap-2">
              {motivosDaUrgencia.map((m) => (
                <button key={m.id} type="button" onClick={() => setMotivoId(motivoId === m.id ? "" : m.id)} aria-pressed={motivoId === m.id} data-motivo-urgencia={m.id}
                  className={cn("min-h-[40px] px-3 rounded-full border text-sm transition-colors",
                    motivoId === m.id ? "border-acento bg-acento text-white font-medium" : "border-surface-border bg-white text-ink hover:bg-surface-page")}>
                  {m.nome}
                </button>
              ))}
            </div>
          </div>
        )}
        {prazo && (
          <p className="flex items-start gap-1.5 text-xs text-ink-muted" data-prazo-contrato>
            <Clock className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
            <span>Prazo do contrato {prazo.contrato} para {URGENCIA_INFO[urgencia].rotulo.toLowerCase()}: {prazo.texto}.</span>
          </p>
        )}
      </fieldset>

      <FormField label="Descrição do problema" name="descricao" required>
        <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} placeholder="Descreva o que está acontecendo…" />
      </FormField>

      <FormField label={aceitaVideo ? "Fotos e vídeo (opcional)" : "Fotos (opcional)"} name="fotos">
        <div className="flex flex-wrap gap-2">
          {fotos.map((f, i) => (
            <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-surface-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.conteudo} alt={f.nome} className="w-full h-full object-cover" />
              <button type="button" onClick={() => setFotos((p) => p.filter((_, j) => j !== i))} aria-label={`Excluir foto ${f.nome}`} className="absolute top-0 right-0 w-11 h-11 flex items-start justify-end p-1"><span className="bg-black/60 text-white rounded-full p-1"><X className="w-3.5 h-3.5" /></span></button>
            </div>
          ))}
          {video && (
            <div className="relative w-20 h-20 rounded-lg border border-surface-border bg-surface-page flex flex-col items-center justify-center text-ink-muted" data-video-escolhido>
              <Video className="w-5 h-5" aria-hidden />
              <span className="text-xs">{(video.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB</span>
              <button type="button" onClick={() => setVideo(null)} disabled={enviando} aria-label={`Excluir vídeo ${video.name}`} className="absolute top-0 right-0 w-11 h-11 flex items-start justify-end p-1"><span className="bg-black/60 text-white rounded-full p-1"><X className="w-3.5 h-3.5" /></span></button>
            </div>
          )}
          {fotos.length < FOTOS_POR_CHAMADO && (
            <label className="w-20 h-20 rounded-lg border-2 border-dashed border-surface-border flex flex-col items-center justify-center text-ink-subtle cursor-pointer hover:border-primary-300">
              <Upload className="w-5 h-5" />
              <span className="text-xs">Adicionar</span>
              <input type="file" accept={aceitaVideo ? "image/*,video/*" : "image/*"} multiple className="hidden" onChange={(e) => { const novas = Array.from(e.target.files ?? []); e.target.value = ""; void addFotos(novas); }} aria-label={aceitaVideo ? "Adicionar fotos ou vídeo" : "Adicionar fotos"} />
            </label>
          )}
        </div>
      </FormField>

      <div className="flex justify-end">
        <button type="submit" disabled={enviando} className="btn-primary min-h-[44px] w-full sm:w-auto" data-enviar-chamado>
          <Send className="w-4 h-4" /> {andamento !== null ? `Enviando o vídeo: ${andamento}%` : enviando ? "Enviando…" : "Enviar chamado"}
        </button>
      </div>
    </form>
    </ErrosDoFormulario>
  );
}
