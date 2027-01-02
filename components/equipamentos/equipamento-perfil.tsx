"use client";

import { rotuloDaOs } from "@/lib/os/rotulo";
import { ItemExcluirRegistro, usePodeExcluir } from "@/components/exclusao/excluir-registro";
import { MenuAcoes } from "@/components/ui/menu-acoes";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { textoFaixaDoEquipamento } from "@/lib/equipamento/temperatura";
import { cn, formatarData, formatarDataHora, LABELS_STATUS_OS } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { EquipamentoAtivoBotao } from "@/components/equipamentos/equipamento-ativo-botao";
import { TrocarEquipamento } from "@/components/equipamentos/trocar-equipamento";
import { QrBotao } from "@/components/equipamentos/qr-botao";
import { TipoIcone } from "@/components/equipamentos/tipo-equipamento";
import { GarantiaSelo, StatusSelo } from "@/components/equipamentos/selos";
import { VisaoGeralEquipamento } from "@/components/equipamentos/visao-geral-equipamento";
import type { VisaoGeralEquipamento as DadosVisaoGeral } from "@/lib/equipamento/visao-geral";
import type { EventoHistorico } from "@/lib/equipamento-historico";
import { separarAtendimentos, tituloRepetido } from "@/lib/equipamentos/atendimentos";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { nomeDoEquipamento, nomeOuFabricante } from "@/lib/equipamento-descricao";
import { situacaoGarantia, diasRestantesGarantia } from "@/lib/equipamento-garantia";
import {
  Pencil, QrCode, ClipboardList, User, ExternalLink, CircleCheck, History, Wrench, FileText, Camera,
  ChevronLeft, ChevronRight, ClipboardPlus, CalendarCheck, CalendarClock, Hash, ShieldCheck,
  Cpu, MapPin, StickyNote, PencilLine, LayoutDashboard, Paperclip, X, ListChecks, MoreHorizontal,
} from "lucide-react";
import { usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { AnexosEquipamento } from "@/components/equipamentos/anexos-equipamento";
import { HistoricoCadastroEquipamento } from "@/components/equipamentos/historico-cadastro-equipamento";
import { diasAteDiaCivil } from "@/lib/fuso";
import { ROTA_FOTO, srcsDasFotos } from "@/lib/arquivos/foto-equipamento-ref";
import { status } from "@/lib/ui/tokens";
import { UnidadeExternaLigacao } from "@/components/equipamentos/unidade-externa-ligacao";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import { ehUnidadeInterna } from "@/lib/equipamento/alteracoes-campo";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import { desenhoDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import { miniaturaDaFoto } from "@/lib/arquivos/miniatura-url";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { textoQuantidade } from "@/lib/tecnico/ficha-equipamento";

interface Indicadores {
  ultimoAtendimento: string | null;
  proxima: { data: string; origem: string; osId: string | null } | null;
  totalAtendimentos: number;
}

interface Props {
  equipamento: any;
  tipoNome: string;
  historico: any[];
  linhaDoTempo: EventoHistorico[];
  indicadores: Indicadores;
  abaInicial?: string;
  /** EQP-01: ?qr=1 abre a ficha com o "QR Code" já aberto (era a aba QR Code da edição) */
  qrAberto?: boolean;
  /** T3 (17): a condensadora a que ele está ligado e as internas ligadas a ele */
  ligacoes?: { ligadaA: EquipamentoLigacao | null; internas: EquipamentoLigacao[] };
  /** Trocar por outro: por qual foi trocado e no lugar de qual entrou */
  trocas?: { trocadoPor: { id: string; rotulo: string } | null; noLugarDe: { id: string; rotulo: string } | null };
  /** A24/A30: quantos dados deste cadastro foram alterados em campo e ainda estão a conferir */
  alteracoesPendentes?: number;
  /** O único aviso a conferir é o da etiqueta ilegível (lib/equipamento/etiqueta-ilegivel) */
  soEtiquetaIlegivel?: boolean;
  /** 31/12: o que falta conferir é só a etiqueta QR lida em campo com o cadastro inativo (o texto do aviso) */
  avisoQrInativo?: string | null;
  /** A32: a Visão geral (as seções da ficha do app mais os valores); ausente = a aba não aparece */
  visaoGeral?: DadosVisaoGeral | null;
  /** GER-05: os dias de aviso da garantia da empresa (sem eles, o padrão de fábrica) */
  avisoGarantiaDias?: number;
}

type EquipamentoLigacao = { id: string; nome: string | null; tipo: string; capacidade: string | null; marca: string; modelo: string; localizacao: string | null; patrimonio: string | null; tipoEquipamento: { nome: string } | null };
/** "Condensadora LG — 48.000 BTU/h, Telhado, TAG C-01" */
const rotuloLigacao = (l: EquipamentoLigacao) =>
  [nomeDoEquipamento(l), l.localizacao, l.patrimonio && `TAG ${l.patrimonio}`].filter(Boolean).join(", ");

/**
 * As abas como no Field: Geral (`dados`, o id de sempre), Anexos, Atendimento (`atendimentos`, o id de sempre, que o
 * atalho do QR Code usa) e Histórico (o do cadastro, de e para). Do Frivo, depois delas: Visão geral e Formulários.
 */
type Aba = "dados" | "anexos" | "atendimentos" | "historico" | "visao" | "formularios";
const ABAS_VALIDAS: Aba[] = ["dados", "anexos", "atendimentos", "historico", "visao", "formularios"];

/**
 * Sem aba pedida, abre na Geral, como no Field (antes, na Visão geral). ?aba=geral e ?aba=atendimento (os nomes da tela)
 * também valem. ?aba=historico agora é o Histórico do cadastro (antes levava aos atendimentos, que têm a própria aba).
 */
export function resolverAba(aba?: string, temVisao = true): Aba {
  if (aba === "geral") return "dados";
  if (aba === "atendimento") return "atendimentos";
  if (aba === "visao" && !temVisao) return "dados";
  return ABAS_VALIDAS.includes(aba as Aba) ? (aba as Aba) : "dados";
}

const ROTULO_GARANTIA: Record<string, string> = { vigente: "Em garantia", vencendo: "Vence em breve", vencida: "Vencida" };

const COR_STATUS: Record<string, string> = {
  CONCLUIDA: "text-ok-texto bg-ok-claro",
  CANCELADA: "text-atrasado-texto bg-atrasado-claro",
  EM_ANDAMENTO: "text-atencao-texto bg-atencao-claro",
  AGENDADA: "text-acento-hover bg-acento-claro",
};
const COR_PONTO: Record<string, string> = {
  CONCLUIDA: "bg-ok",
  CANCELADA: "bg-atrasado",
  EM_ANDAMENTO: "bg-atencao",
  AGENDADA: "bg-acento",
};

function haQuanto(iso: string) {
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  if (dias < 30) return `há ${dias} dias`;
  if (dias < 365) { const m = Math.floor(dias / 30); return m === 1 ? "há 1 mês" : `há ${m} meses`; }
  const a = Math.floor(dias / 365);
  return a === 1 ? "há 1 ano" : `há ${a} anos`;
}
function emQuanto(iso: string) {
  const dias = diasAteDiaCivil(iso) ?? 0; // pelo dia de Brasília
  if (dias <= 0) return "hoje";
  if (dias === 1) return "amanhã";
  return `em ${dias} dias`;
}

export function EquipamentoPerfil({ equipamento: e, tipoNome, historico, linhaDoTempo, indicadores, abaInicial, qrAberto = false, ligacoes, trocas, alteracoesPendentes = 0, soEtiquetaIlegivel = false, avisoQrInativo = null, visaoGeral, avisoGarantiaDias }: Props) {
  const { pode } = usePermissoes();
  const painel = usePainelSobreLista();
  const podeEditar = pode("equipamentos", "editar");
  // Campo-ponte: sem o módulo QR Codes, a ficha não oferece gerar, gerenciar nem imprimir etiqueta
  // — mas o código do QR que o equipamento JÁ tem continua à vista (desligar não apaga).
  const temQr = useModulos().tem("qrcodes");
  // Quem só cria equipamentos também precisa gerar o QR depois (não tem acesso à edição)
  const podeGerarQr = temQr && (podeEditar || pode("equipamentos", "criar"));
  const podeAbrirOs = pode("ordens", "criar");
  const podeExcluir = usePodeExcluir("equipamento");
  const podeTirar = podeExcluir || (e.ativo && pode("equipamentos", "excluir"));
  const podeEtiqueta = temQr && pode("qrcodes", "visualizar");
  // EQP-01: um botão só ("QR Code") para ver, imprimir, baixar, gerar, vincular e desvincular
  const podeQr = { podeVincular: podeGerarQr, podeDesvincular: temQr && podeEditar, podeImprimir: podeEtiqueta };
  const qrDaFicha = e.qrcode ? { id: e.qrcode.id, codigo: e.qrcode.codigo } : null;
  const mostraQr = temQr && (!!qrDaFicha || podeGerarQr);
  // ?aba=atendimentos abre direto na linha do tempo (ex.: atalho do QR Code para a equipe)
  const temVisao = !!visaoGeral;
  const [aba, setAba] = useState<Aba>(resolverAba(abaInicial, temVisao));
  const [fotoAtual, setFotoAtual] = useState(0);
  const abasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (abaInicial && resolverAba(abaInicial, temVisao) !== resolverAba(undefined, temVisao)) abasRef.current?.scrollIntoView({ block: "start" });
  }, [abaInicial, temVisao]);

  const cliente = e.unidade?.cliente;
  const clienteNome = cliente ? (nomeExibido(cliente)) : null;
  const titulo = nomeOuFabricante(e);
  // Os dois formatos: data URL antiga vai direto; "arquivo:" vira a rota que confere a permissão
  const fotos: string[] = srcsDasFotos(e.fotos, ROTA_FOTO.escritorio(e.id));
  const diasGarantia = diasRestantesGarantia(e.garantiaAte);
  const situacao = situacaoGarantia(e.garantiaAte, undefined, avisoGarantiaDias);

  // Links "ver todos os equipamentos deste local"
  const qsLocal = (nivel: "cliente" | "unidade" | "setor") => {
    const p = new URLSearchParams();
    if (cliente) p.set("cliente", cliente.id);
    if (nivel !== "cliente") p.set("unidade", e.unidadeId);
    if (nivel === "setor" && e.setor) p.set("setor", e.setor);
    return `/equipamentos?${p.toString()}`;
  };

  // "Abrir OS" já com cliente/unidade e a identificação do equipamento na descrição.
  // D17 (O10): e com o equipamento já marcado como atendido (o mesmo vínculo da gaveta da Nova OS)
  const novaOsHref = (() => {
    const p = new URLSearchParams();
    if (cliente) p.set("clienteId", cliente.id);
    p.set("unidadeId", e.unidadeId);
    p.set("equipamentoId", e.id);
    const ident = [titulo, e.numeroSerie && `S/N ${e.numeroSerie}`, e.patrimonio && `TAG ${e.patrimonio}`].filter(Boolean).join(" · ");
    const local = setorESala(e) ?? "";
    p.set("descricao", `Atendimento ao equipamento ${ident}${local ? ` (${local})` : ""}.`);
    return `/ordens/nova?${p.toString()}`;
  })();

  const abas: { id: Aba; label: string; icone: typeof History; badge?: number }[] = [
    { id: "dados", label: "Geral", icone: FileText },
    { id: "anexos", label: "Anexos", icone: Paperclip },
    { id: "atendimentos", label: "Atendimento", icone: Wrench, badge: linhaDoTempo.length },
    { id: "historico", label: "Histórico", icone: History },
    ...(temVisao ? [{ id: "visao" as const, label: "Visão geral", icone: LayoutDashboard }] : []),
    { id: "formularios", label: "Formulários", icone: ClipboardList, badge: historico.length },
  ];

  return (
    <div className="space-y-4">
      {/* ── Topo: o nome, a situação e as ações. Cada dado aparece uma vez (como no Field): cliente, local, série, TAG
          e garantia ficam em Geral; nas outras abas, onde Geral não está à vista, o local e a garantia vêm aqui ── */}
      <section className="bg-white rounded-card border border-surface-border overflow-hidden" data-topo-equipamento>
        <div className="p-4 sm:p-5 space-y-3">
          {!painel && (
            <Link href="/equipamentos" className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-primary-600">
              <ChevronLeft className="w-4 h-4" aria-hidden /> Equipamentos
            </Link>
          )}
          <div className="flex flex-wrap items-start xl:items-center gap-3">
            <TipoIcone tipo={e.tipo} tamanho="md" className="shrink-0" />
            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight leading-tight break-words">{titulo}</h1>
              <div className="flex items-center gap-1.5 flex-wrap">
                <StatusSelo ativo={e.ativo} />
                {aba !== "dados" && <GarantiaSelo fim={e.garantiaAte} avisoDias={avisoGarantiaDias} />}
              </div>
            </div>
            {/* Ações: no computador, na linha do nome; no celular, embaixo */}
            <div className="order-last basis-full xl:order-none xl:basis-auto flex items-center gap-2 flex-wrap" data-acoes-equipamento>
              {podeAbrirOs && e.ativo && (
                <Link href={novaOsHref} className="inline-flex items-center gap-1.5 text-sm font-semibold bg-primary-500 hover:bg-primary-600 text-white rounded-lg px-3.5 py-2 shadow-sm">
                  <ClipboardPlus className="w-4 h-4" /> Abrir OS
                </Link>
              )}
              {mostraQr && <QrBotao equipamentoId={e.id} qr={qrDaFicha} abertoInicial={qrAberto} {...podeQr} />}
              {podeEditar && (
                <Link href={`/equipamentos/${e.id}/editar`} className="inline-flex items-center gap-1.5 text-sm text-ink border border-surface-border rounded-lg px-3 py-2 hover:border-primary-300 hover:text-primary-600">
                  <Pencil className="w-4 h-4" /> Editar
                </Link>
              )}
              {e.ativo && <TrocarEquipamento equipamento={e} />}
              {!e.ativo && <EquipamentoAtivoBotao id={e.id} nome={titulo} ativo={false} variante="botao" />}
            </div>
            {/* O que tira o equipamento do uso fica no menu, ao lado do fechar: a linha dos botões cabe em 390 */}
            {podeTirar && (
              <MenuAcoes rotulo="Mais opções" largura="min-w-44" dadosGatilho={{ "data-opcoes-equipamento": "" }} gatilho={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                classeGatilho="shrink-0 inline-flex items-center justify-center w-10 h-10 max-sm:w-11 max-sm:h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:border-primary-300">
                {(fechar) => (
                  <>
                    {e.ativo && <EquipamentoAtivoBotao id={e.id} nome={titulo} ativo variante="item" fechar={fechar} />}
                    <ItemExcluirRegistro tipo="equipamento" id={e.id} nome={titulo} voltarPara="/equipamentos" fechar={fechar} />
                  </>
                )}
              </MenuAcoes>
            )}
            {/* No painel sobre a lista (como no Field): o X volta à lista, como o Esc */}
            {painel && (
              <button type="button" onClick={painel.fechar} aria-label="Fechar e voltar à lista" title="Fechar (Esc)" data-fechar-equipamento
                className="shrink-0 inline-flex items-center justify-center w-10 h-10 max-sm:w-11 max-sm:h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:border-primary-300">
                <X className="w-5 h-5" aria-hidden />
              </button>
            )}
          </div>
          {aba !== "dados" && (
            <nav className="flex items-center gap-1 text-xs text-ink-muted flex-wrap" aria-label="Local do equipamento">
              <MapPin className="w-3.5 h-3.5 text-ink-subtle" aria-hidden />
              {clienteNome && <Link href={qsLocal("cliente")} className="hover:text-primary-600 font-medium">{clienteNome}</Link>}
              {e.unidade?.nome && (<><ChevronRight className="w-3 h-3 text-ink-subtle" aria-hidden /><Link href={qsLocal("unidade")} className="hover:text-primary-600">{e.unidade.nome}</Link></>)}
              {e.setor && (<><ChevronRight className="w-3 h-3 text-ink-subtle" aria-hidden /><Link href={qsLocal("setor")} className="hover:text-primary-600">{e.setor}</Link></>)}
              {e.localizacao && (<><ChevronRight className="w-3 h-3 text-ink-subtle" aria-hidden /><span className="text-ink">{e.localizacao}</span></>)}
            </nav>
          )}
        </div>

        {/* ── VISÃO RÁPIDA ── */}
        <div className="grid grid-cols-3 border-t border-surface-border divide-x divide-surface-border" data-visao-rapida>
          <Indicador
            icone={CalendarCheck} rotulo="Último atendimento"
            valor={indicadores.ultimoAtendimento ? formatarData(indicadores.ultimoAtendimento) : "—"}
            detalhe={indicadores.ultimoAtendimento ? haQuanto(indicadores.ultimoAtendimento) : "Nenhum registrado"}
          />
          <Indicador
            icone={CalendarClock} rotulo="Próxima manutenção"
            valor={indicadores.proxima ? formatarData(indicadores.proxima.data) : "—"}
            detalhe={indicadores.proxima ? `${emQuanto(indicadores.proxima.data)} · ${indicadores.proxima.origem}` : "Nada agendado"}
            href={indicadores.proxima?.osId ? `/ordens/${indicadores.proxima.osId}` : undefined}
          />
          <Indicador
            icone={Wrench} rotulo="Atendimentos" valor={String(indicadores.totalAtendimentos)}
            detalhe="concluídos" onClick={() => setAba("atendimentos")}
          />
        </div>
      </section>

      {(trocas?.trocadoPor || trocas?.noLugarDe) && (
        <div className="flex flex-col gap-1 rounded-card border border-surface-border bg-white px-4 py-3 text-sm text-ink-muted" data-troca-equipamento>
          {trocas.trocadoPor && <p className="break-words">Trocado por <Link href={`/equipamentos/${trocas.trocadoPor.id}`} className="font-medium text-primary-600 hover:underline">{trocas.trocadoPor.rotulo}</Link></p>}
          {trocas.noLugarDe && <p className="break-words">No lugar de <Link href={`/equipamentos/${trocas.noLugarDe.id}`} className="font-medium text-primary-600 hover:underline">{trocas.noLugarDe.rotulo}</Link>, com o histórico anterior</p>}
        </div>
      )}

      {/* A24/A30: dados deste cadastro alterados em campo, a conferir */}
      {alteracoesPendentes > 0 && (
        <Link href={`/equipamentos/conferir?equipamentoId=${e.id}`} data-alteracoes-pendentes={alteracoesPendentes}
          className="flex items-center gap-2 rounded-card border border-atencao/30 bg-atencao-claro text-atencao-texto px-4 py-3 text-sm font-medium hover:underline">
          <PencilLine className="w-4 h-4 shrink-0" />
          {avisoQrInativo ?? (soEtiquetaIlegivel ? "Etiqueta ilegível na visita: falta completar a marca e o modelo" : alteracoesPendentes === 1 ? "1 dado deste cadastro alterado em campo, a conferir" : `${alteracoesPendentes} dados deste cadastro alterados em campo, a conferir`)}
        </Link>
      )}

      {/* ── Abas ── */}
      <div ref={abasRef} className="flex gap-1 border-b border-surface-border overflow-x-auto sticky top-0 z-10 bg-surface-page/95 backdrop-blur -mx-1 px-1 scroll-mt-2">
        {abas.map((a) => (
          <button key={a.id} onClick={() => setAba(a.id)} data-aba={a.id} aria-pressed={aba === a.id}
            className={cn("inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors",
              aba === a.id ? "border-primary-500 text-primary-600" : "border-transparent text-ink-muted hover:text-ink")}>
            <a.icone className="w-4 h-4" />
            {a.label}
            {a.badge !== undefined && a.badge > 0 && <span className="text-[10px] bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded-full">{a.badge}</span>}
          </button>
        ))}
      </div>

      {/* ── Visão geral (A32) ── */}
      {aba === "visao" && visaoGeral && <VisaoGeralEquipamento dados={visaoGeral} avisoGarantiaDias={avisoGarantiaDias} onVerAtendimentos={() => setAba("atendimentos")} />}

      {/* ── Ficha técnica ── */}
      {aba === "dados" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Como no Field: imagem, cliente, local, setor, ambiente, série, tipo, modelo, QR code, TAG e capacidade,
              sempre à vista (vazio mostra "-") */}
          <section className="col-span-full bg-white rounded-card border border-surface-border p-4" data-geral-field>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><FileText className="w-4 h-4 text-primary-500" /> Dados do equipamento</h3>
              <Link href={qsLocal(e.setor ? "setor" : "unidade")} className="text-xs text-primary-600 hover:text-primary-700 whitespace-nowrap"><span className="max-sm:hidden">Ver equipamentos deste local</span><span className="sm:hidden">Equipamentos do local</span></Link>
            </div>
            {/* No celular, a foto ocupa um quadro da grade, ao lado do cliente e do local; sem foto, uma faixa baixa */}
            <div className="max-sm:grid max-sm:grid-cols-2 max-sm:gap-y-3 sm:flex gap-4">
              <div className={cn("sm:w-36 sm:h-36 shrink-0 rounded-lg border border-surface-border bg-surface-alt overflow-hidden relative", fotos.length > 0 ? "max-sm:row-span-2 max-sm:min-h-24" : "max-sm:col-span-2 h-14")} data-campo-equipamento="imagem">
                {fotos.length > 0 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fotos[Math.min(fotoAtual, fotos.length - 1)]} alt={`Imagem de ${titulo}`} className="absolute inset-0 w-full h-full object-cover" />
                ) : (
                  <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-subtle">Sem foto</p>
                )}
                {fotos.length > 1 && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {fotos.map((_, i) => (
                      <button key={i} type="button" onClick={() => setFotoAtual(i)} aria-label={`Foto ${i + 1}`}
                        className={cn("w-2 h-2 rounded-full transition-colors", i === fotoAtual ? "bg-white" : "bg-white/50")} />
                    ))}
                  </div>
                )}
              </div>
              <dl className="max-sm:contents grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-3 flex-1 min-w-0">
                {([
                  ["cliente", "Cliente", clienteNome && <Link href={qsLocal("cliente")} className="hover:text-primary-600" title="Ver equipamentos deste cliente">{clienteNome}</Link>, false],
                  ["local", "Local", e.unidade?.nome && <Link href={qsLocal("unidade")} className="hover:text-primary-600" title="Ver equipamentos deste local">{e.unidade.nome}</Link>, false],
                  ["setor", "Setor", e.setor, false],
                  ["ambiente", "Ambiente", e.localizacao, false],
                  ["serie", "Nº de série", e.numeroSerie, true],
                  ["tipo", "Tipo", tipoNome, false],
                  ["modelo", "Modelo", e.modelo, false],
                  ["qrcode", "QR Code", e.qrcode?.codigo, true],
                  ["tag", "TAG", e.patrimonio, true],
                  ["capacidade", "Capacidade", e.capacidade, false],
                ] as const).map(([id, label, valor, mono]) => (
                  <div key={id} className="min-w-0" data-campo-equipamento={id}>
                    <dt className="text-[11px] text-ink-muted uppercase tracking-wide">{label}</dt>
                    <dd className={cn("text-sm text-ink font-medium mt-0.5 break-words", mono && "font-mono text-[13px]")}>{valor || "-"}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
          <CardFicha titulo="Especificações técnicas" icone={Cpu} itens={[
            { label: "Marca", valor: e.marca },
            { label: "Ano de fabricação", valor: e.anoFabricacao },
            { label: "Fluido refrigerante", valor: e.fluido },
            { label: "Tensão", valor: e.tensao },
            { label: "Potência", valor: e.potencia },
            { label: "Fase", valor: e.fase },
            { label: "Corrente nominal", valor: e.correnteNominal },
            ...(textoFaixaDoEquipamento(e) ? [{ label: "Faixa de temperatura", valor: textoFaixaDoEquipamento(e) }] : []),
            { label: "Instalação", valor: e.dataInstalacao ? formatarData(e.dataInstalacao) : null },
          ]} />
          {/* T3 (17): a unidade externa (split 1 para 1: os dados aqui; multi-split/VRF: a condensadora ligada).
              A24/A30: Ligar unidade externa, Trocar e Desligar; na condensadora, as Evaporadoras ligadas */}
          <UnidadeExternaLigacao
            equipamentoId={e.id}
            externo={ehUnidadeExterna({ chave: e.tipoEquipamento?.chaveEnum ?? e.tipo, nome: tipoNome })}
            interno={ehUnidadeInterna(e.tipoEquipamento?.chaveEnum ?? e.tipo)}
            ligadaA={ligacoes?.ligadaA ? { id: ligacoes.ligadaA.id, rotulo: rotuloLigacao(ligacoes.ligadaA) } : null}
            internas={(ligacoes?.internas ?? []).map((i) => ({ id: i.id, rotulo: rotuloLigacao(i) }))}
            externa={{ marca: e.externaMarca, modelo: e.externaModelo, numeroSerie: e.externaNumeroSerie, local: e.externaLocal }}
            unidadeId={e.unidadeId}
            podeEditar={podeEditar}
          />
          <CardFicha titulo="Garantia" icone={ShieldCheck} itens={[
            { label: "Situação", valor: situacao ? <span className={situacao === "vencida" ? "text-atrasado-texto" : situacao === "vencendo" ? "text-atencao-texto" : undefined}>{ROTULO_GARANTIA[situacao]}</span> : null },
            { label: "Início", valor: e.garantiaInicio ? formatarData(e.garantiaInicio) : null },
            { label: "Fim", valor: e.garantiaAte ? formatarData(e.garantiaAte) : null },
            { label: "Dias restantes", valor: diasGarantia !== null && diasGarantia >= 0 ? String(diasGarantia) : null },
          ]} vazio="Garantia não informada." />
          {(e.observacoesTecnicas || e.observacoes) && (
            <section className="bg-white rounded-card border border-surface-border p-4 space-y-3">
              <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><StickyNote className="w-4 h-4 text-primary-500" /> Observações</h3>
              {e.observacoesTecnicas && (
                <div>
                  <p className="text-[11px] text-ink-muted uppercase tracking-wide mb-0.5">Técnicas</p>
                  <p className="text-sm text-ink whitespace-pre-wrap">{e.observacoesTecnicas}</p>
                </div>
              )}
              {e.observacoes && (
                <div>
                  <p className="text-[11px] text-ink-muted uppercase tracking-wide mb-0.5">Gerais</p>
                  <p className="text-sm text-ink whitespace-pre-wrap">{e.observacoes}</p>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* ── Anexos (como no Field): fotos do cadastro, dos atendimentos e arquivos das OS, só leitura ── */}
      {aba === "anexos" && <AnexosEquipamento equipamentoId={e.id} ativo={aba === "anexos"} />}

      {/* ── Histórico do cadastro (como no Field): quem mudou o quê, de e para ── */}
      {aba === "historico" && <HistoricoCadastroEquipamento equipamentoId={e.id} ativo={aba === "historico"} />}

      {/* ── Atendimentos (linha do tempo) ── */}
      {aba === "atendimentos" && <LinhaDoTempo eventos={linhaDoTempo} onVerRespostas={() => setAba("formularios")} />}

      {/* ── Formulários (histórico por OS) ── */}
      {aba === "formularios" && (
        <div className="space-y-3">
          {historico.length === 0 ? (
            <PrimeiraVez icone={ClipboardList} frase="Nenhum formulário respondido." />
          ) : (
            historico.map((h) => (
              <div key={h.chave} className="bg-white rounded-card border border-surface-border overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-surface-alt border-b border-surface-border">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink flex items-center gap-2">
                      <ClipboardList className="w-3.5 h-3.5 text-primary-500" /> {h.formularioNome}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                      {h.tipoOs && <span className="inline-flex items-center gap-1 text-ink-muted bg-surface-page border border-surface-border px-1.5 py-px rounded-full"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: h.tipoOs.cor }} aria-hidden />{h.tipoOs.nome}</span>}
                      <span>{formatarDataHora(h.respondidoEm)}</span>
                      {h.respondidoPor && <span className="flex items-center gap-1"><User className="w-3 h-3" />{h.respondidoPor}</span>}
                    </p>
                  </div>
                  <LinkSePode href={`/ordens/${h.osId}`} className="text-[11px] text-primary-600 hover:text-primary-700 flex items-center gap-1 whitespace-nowrap shrink-0">
                    {rotuloDaOs(h.osNumero)} <ExternalLink className="w-3 h-3" />
                  </LinkSePode>
                </div>
                <div className="divide-y divide-surface-border/60">
                  {h.campos.map((c: any, i: number) => (
                    <div key={i} className="flex items-start justify-between gap-4 px-4 py-2">
                      <span className="text-xs text-ink-muted">{c.label}</span>
                      <span className="text-sm text-ink text-right max-w-[60%]">{renderValor(c)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ───────── Visão rápida ───────── */
function Indicador({ icone: Icone, rotulo, valor, detalhe, tom, href, onClick }: {
  icone: typeof Wrench; rotulo: string; valor: string; detalhe: string; tom?: string; href?: string; onClick?: () => void;
}) {
  const conteudo = (
    <>
      <p className="text-[11px] font-medium text-ink-muted sm:uppercase sm:tracking-wide flex items-center gap-1.5 leading-tight">
        <Icone className="hidden sm:block w-3.5 h-3.5 shrink-0" aria-hidden /> {rotulo}
      </p>
      <div className="mt-1 xl:flex xl:flex-wrap xl:items-baseline xl:gap-x-2">
        <p className={cn("text-[15px] sm:text-lg font-bold text-ink tabular-nums leading-tight", tom)}>{valor}</p>
        {/* No celular a coluna é estreita e não há dica do mouse: o texto aparece inteiro */}
        <p className="text-[11px] text-ink-muted mt-0.5 sm:line-clamp-2 [overflow-wrap:anywhere]">{detalhe}</p>
      </div>
    </>
  );
  const classe = "flex flex-col items-start text-left p-2.5 sm:px-4 sm:py-3 min-w-0";
  if (href) return <LinkSePode href={href} className={cn(classe, "hover:bg-surface-alt/60")} semAcesso={<div className={classe}>{conteudo}</div>}>{conteudo}</LinkSePode>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(classe, "hover:bg-surface-alt/60")}>{conteudo}</button>;
  return <div className={classe}>{conteudo}</div>;
}

/* ───────── Ficha técnica ───────── */
function CardFicha({ titulo, icone: Icone, itens, acao, vazio }: {
  titulo: string; icone: typeof Wrench;
  itens: { label: string; valor?: React.ReactNode; mono?: boolean }[];
  acao?: React.ReactNode; vazio?: string;
}) {
  const preenchidos = itens.filter((i) => i.valor);
  return (
    <section className="bg-white rounded-card border border-surface-border p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><Icone className="w-4 h-4 text-primary-500" /> {titulo}</h3>
        {acao}
      </div>
      {preenchidos.length === 0 ? (
        <p className="text-sm text-ink-subtle">{vazio ?? "Nada informado."}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {preenchidos.map((i) => (
            <div key={i.label} className="min-w-0">
              <dt className="text-[11px] text-ink-muted uppercase tracking-wide">{i.label}</dt>
              <dd className={cn("text-sm text-ink font-medium mt-0.5 break-words", i.mono && "font-mono text-[13px]")}>{i.valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/* ───────── Linha do tempo ───────── */
function LinhaDoTempo({ eventos, onVerRespostas }: { eventos: EventoHistorico[]; onVerRespostas: () => void }) {
  if (eventos.length === 0) return <PrimeiraVez icone={History} frase="Nenhum atendimento registrado." />;

  // Como no Field: primeiro o que já foi feito, da última visita para trás; o que está agendado vem depois, do mais próximo
  const { visitas, proximos, canceladas } = separarAtendimentos(eventos);

  // Agrupa por mês/ano para leitura rápida
  const agrupar = (lista: EventoHistorico[]) => {
    const grupos: { chave: string; rotulo: string; itens: EventoHistorico[] }[] = [];
    for (const ev of lista) {
      // Mês/ano do atendimento em Brasília
      const chave = formatarData(ev.data, "yyyy-MM");
      let g = grupos[grupos.length - 1];
      if (!g || g.chave !== chave) {
        const rotulo = formatarData(ev.data, "MMMM 'de' yyyy");
        g = { chave, rotulo: rotulo.charAt(0).toUpperCase() + rotulo.slice(1), itens: [] };
        grupos.push(g);
      }
      g.itens.push(ev);
    }
    return grupos;
  };
  const secoes = [
    ...(visitas.length ? [{ id: "visitas", titulo: "Visitas", grupos: agrupar(visitas) }] : []),
    ...(proximos.length ? [{ id: "proximos", titulo: "Agendados", grupos: agrupar(proximos) }] : []),
    ...(canceladas.length ? [{ id: "canceladas", titulo: "Cancelados", grupos: agrupar(canceladas) }] : []),
  ];

  return (
    <div className="space-y-8">
      {secoes.map((s) => (
      <section key={s.id} className="space-y-5" data-atendimentos={s.id}>
      <h3 className="text-sm font-semibold text-ink">{s.titulo}</h3>
      {s.grupos.map((g) => (
        <div key={g.chave}>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">{g.rotulo}</p>
          <ol className="relative ml-2 border-l-2 border-surface-border space-y-3">
            {g.itens.map((ev) => {
              return (
                <li key={ev.chave} className="relative pl-5">
                  <span className={cn("absolute -left-[7px] top-4 w-3 h-3 rounded-full ring-4 ring-surface-page", COR_PONTO[ev.status] ?? "bg-primary-400")} />
                  <div className="bg-white rounded-card border border-surface-border p-3.5 sm:p-4">
                    <div className="flex items-start gap-3">
                      {/* Data em destaque */}
                      <div className="text-center shrink-0 w-11">
                        <p className="text-lg font-bold text-ink leading-none tabular-nums">{formatarData(ev.data, "dd")}</p>
                        <p className="text-[10px] text-ink-muted uppercase mt-0.5">{formatarData(ev.data, "MMM")}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-ink leading-snug">
                            {ev.tipoServico && (
                              <span className="inline-flex items-center gap-1 align-middle text-[10px] font-medium text-ink-muted bg-surface-page border border-surface-border px-1.5 py-px rounded-full mr-1.5">
                                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: ev.tipoServico.cor ?? status.previsto.DEFAULT }} aria-hidden />
                                {ev.tipoServico.nome}
                              </span>
                            )}
                            {!tituloRepetido(ev) && ev.titulo}
                          </p>
                          <span className={cn("text-[10px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap shrink-0", COR_STATUS[ev.status] ?? "text-ink-muted bg-surface-alt")}>
                            {LABELS_STATUS_OS[ev.status] ?? ev.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-muted mt-1 flex items-center gap-3 flex-wrap">
                          {ev.tecnico && <span className="flex items-center gap-1"><Wrench className="w-3 h-3" />{ev.tecnico}</span>}
                          {ev.equipamentoFeito && <span className="flex items-center gap-1 text-ok-texto"><CircleCheck className="w-3 h-3" />Equipamento atendido</span>}
                          <span className="flex items-center gap-1"><Hash className="w-3 h-3" />{ev.os.numero}</span>
                          {ev.onde && <span className="flex items-center gap-1 min-w-0" data-onde-foi><MapPin className="w-3 h-3 shrink-0" />{ev.onde}</span>}
                        </p>

                        {ev.resumo && <p className="text-xs text-ink mt-2 whitespace-pre-wrap line-clamp-3">{ev.resumo}</p>}

                        {/* Execução deste equipamento: checklist do tipo, observação e as fotos DELE */}
                        {ev.checklist && (
                          <div className="mt-2.5" data-checklist-historico>
                            <p className="text-xs text-ink-muted flex items-center gap-1.5 flex-wrap">
                              <ListChecks className="w-3.5 h-3.5 text-primary-500" />Checklist
                              <span className="px-1.5 py-px rounded bg-ok-claro text-ok-texto font-semibold">{ev.checklist.ok} OK</span>
                              {ev.checklist.atencao > 0 && <span className="px-1.5 py-px rounded bg-atencao-claro text-atencao-texto font-semibold">{ev.checklist.atencao} Atenção</span>}
                              {ev.checklist.naoSeAplica > 0 && <span className="px-1.5 py-px rounded bg-surface-linha text-ink-muted font-semibold">{ev.checklist.naoSeAplica} N/A</span>}
                            </p>
                            {ev.checklist.itensAtencao.length > 0 && (
                              <p className="text-[11px] text-atencao-texto mt-1" data-itens-atencao>Atenção: {ev.checklist.itensAtencao.join(" · ")}</p>
                            )}
                          </div>
                        )}
                        {(ev.medicoes ?? []).length > 0 && (
                          <div className="mt-2" data-medicoes-historico>
                            <p className="text-[11px] text-ink-muted">Medições</p>
                            <ul className="flex flex-wrap gap-1.5 mt-0.5">
                              {ev.medicoes.map((m, i) => (
                                <li key={i} className="text-[11px] rounded bg-primary-50 text-primary-800 px-1.5 py-0.5">
                                  {m.texto}: <b className="tabular-nums">{m.valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}{m.unidade ? ` ${m.unidade}` : ""}</b>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {(ev.itens ?? []).length > 0 && (
                          <p className="text-xs text-ink mt-1.5 break-words" data-itens-historico>
                            <span className="text-ink-muted">Serviços e peças: </span>{ev.itens!.join(" · ")}
                          </p>
                        )}
                        {(ev.materiais ?? []).length > 0 && (
                          <p className="text-xs text-ink mt-1.5 break-words" data-materiais-historico>
                            <span className="text-ink-muted">Materiais: </span>{ev.materiais!.map((m) => `${textoQuantidade(m)} ${m.descricao}`).join(" · ")}
                          </p>
                        )}
                        {ev.observacao && <p className="text-xs text-ink mt-1.5 whitespace-pre-wrap" data-observacao-historico><span className="text-ink-muted">Observação: </span>{ev.observacao}</p>}
                        {(ev.audios ?? []).map((a) => (
                          <div key={a.url} className="mt-1.5" data-audio-historico>
                            <p className="text-[11px] text-ink-muted">Áudio — {a.texto}</p>
                            <audio controls preload="none" src={a.url} className="h-8 w-full max-w-xs" />
                          </div>
                        ))}
                        {(ev.adicionais ?? []).map((ad, i) => (
                          <div key={i} className="mt-2 rounded-lg border border-acento/20 bg-acento-claro/60 px-2 py-1.5" data-adicional-historico>
                            <p className="text-[11px]"><span className="font-bold uppercase tracking-wide text-acento-hover">Adicional</span> <span className="text-ink">{ad.descricao}</span></p>
                            {ad.fotos.length > 0 && (
                              <div className="flex gap-1.5 mt-1 overflow-x-auto">
                                {ad.fotos.slice(0, 6).map((url) => (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <a key={url} href={url} target="_blank" rel="noreferrer" className="shrink-0"><img src={url} alt="Foto do serviço adicional" loading="lazy" className="w-12 h-12 rounded object-cover border border-acento/20" /></a>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                        {ev.fotos.length > 0 && (
                          <div className="flex gap-1.5 mt-2 overflow-x-auto" data-fotos-historico>
                            {ev.fotos.slice(0, 8).map((url) => (
                              <a key={url} href={url} target="_blank" rel="noreferrer" className="shrink-0">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={miniaturaDaFoto(url)} alt="Foto do atendimento" loading="lazy" className="w-14 h-14 rounded-lg object-cover border border-surface-border" />
                              </a>
                            ))}
                            {ev.fotos.length > 8 && <span className="shrink-0 w-14 h-14 rounded-lg bg-surface-alt text-xs text-ink-muted flex items-center justify-center">+{ev.fotos.length - 8}</span>}
                          </div>
                        )}

                        {ev.formularios.length > 0 && (
                          <div className="mt-2.5 space-y-2">
                            {ev.formularios.map((fm, i) => (
                              <div key={i}>
                                <p className="text-xs text-ink-muted flex items-center gap-1.5">
                                  <ClipboardList className="w-3.5 h-3.5 text-primary-500" />{fm.nome}
                                  {fm.fotos.length > 0 && <span className="inline-flex items-center gap-0.5 text-ink-subtle"><Camera className="w-3 h-3" />{fm.fotos.length}</span>}
                                </p>
                                {fm.fotos.length > 0 && (
                                  <div className="flex gap-1.5 mt-1.5 overflow-x-auto">
                                    {fm.fotos.slice(0, 6).map((url, j) => (
                                      <a key={j} href={url} target="_blank" rel="noreferrer" className="shrink-0">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={url} alt={fm.nome} loading="lazy" className="w-14 h-14 rounded-lg object-cover border border-surface-border" />
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex items-center gap-4 flex-wrap text-xs">
                          <LinkSePode semAcesso={null} href={`/ordens/${ev.os.id}`} className="font-medium text-primary-600 hover:text-primary-700 inline-flex items-center gap-1">
                            Abrir OS <ExternalLink className="w-3 h-3" />
                          </LinkSePode>
                          {ev.formularios.length > 0 && (
                            <button type="button" onClick={onVerRespostas} className="text-primary-600 hover:text-primary-700 inline-flex items-center gap-1">
                              <ClipboardList className="w-3 h-3" /> Ver respostas
                            </button>
                          )}
                          {ev.linkRelatorio && ev.status === "CONCLUIDA" && (
                            <a href={ev.linkRelatorio} target="_blank" rel="noreferrer" data-link-relatorio className="text-primary-600 hover:text-primary-700 inline-flex items-center gap-1">
                              <FileText className="w-3 h-3" /> Relatório
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      </section>
      ))}
    </div>
  );
}

function renderValor(c: any) {
  if (c.tipo === "ASSINATURA" && desenhoDaAssinatura(c)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c.arquivoUrl} alt={c.label} className="h-14 max-w-[10rem] rounded-lg object-contain border border-surface-border bg-white inline-block" />;
  }
  if (c.tipo === "FOTO") {
    return c.arquivoUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={c.arquivoUrl} alt={c.label} className="w-14 h-14 rounded-lg object-cover border border-surface-border inline-block" />
      : <span className="text-ink-muted">—</span>;
  }
  if (c.tipo === "SIM_NAO") {
    const sim = c.resposta === "Sim" || c.resposta === "true";
    return <span className={cn("inline-flex items-center gap-1", sim ? "text-ok-texto" : c.resposta === "Atenção" ? "text-atencao-texto" : "text-ink")}>{sim && <CircleCheck className="w-3.5 h-3.5" />}{c.resposta || "—"}</span>;
  }
  return <span>{c.resposta || "—"}</span>;
}
