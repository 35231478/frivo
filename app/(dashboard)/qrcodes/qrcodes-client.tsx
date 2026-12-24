"use client";

import { semAcento } from "@/lib/listagem";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { useFiltroUrl, useListagemUrl } from "@/components/listagem/use-listagem-url";
import { CheckboxLinha, CheckboxPagina, SelecaoMassaProvider, useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa, type PedidoAcaoMassa } from "@/components/acoes-massa/barra";
import { Printer, Link2, Unlink, Ban, RotateCcw } from "lucide-react";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";
import { ALVO_TOQUE, ENTRE_ALVOS } from "@/lib/listas/alvo-toque";
import type { AcaoItem } from "@/lib/acoes-massa/acoes";
import { filtrarQrcodes, FILTROS_STATUS_QR, previaAcaoQr, type LinhaQr } from "@/lib/qrcodes/lista";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

type QrItem = LinhaQr;

interface Props {
  lista: QrItem[];
  equipamentosLivres: { id: string; nome: string }[];
  /** Próximo código pelo contador da empresa (Configurações › Numeração), ex.: QR-104 */
  proximoCodigo: string;
}

const AJUDA = "Inativa, a etiqueta deixa de abrir a página pública e pode ser reativada. Cancelada (perdida ou danificada) não volta e libera o equipamento para uma etiqueta nova.";

const COLUNAS: ColunaPro[] = [
  { id: "sel", titulo: "Selecionar", fixa: true, largura: 36, semTitulo: true, classe: "pl-3" },
  { id: "codigo", titulo: "Código", largura: 150, obrigatoria: true },
  { id: "equipamento", titulo: "Equipamento", obrigatoria: true, minimo: 180, classe: "truncate" },
  { id: "status", titulo: "Situação", largura: 100 },
  { id: "motivo", titulo: "Motivo", largura: 240, classe: "truncate" },
  { id: "criado", titulo: "Criado em", largura: 110 },
  { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, largura: 128, alinhar: "direita" },
];

/** Quantos equipamentos o diálogo de vincular mostra de uma vez (o resto vem pela pesquisa) */
const LIMITE_OPCOES = 50;

/** Quantas etiquetas a lista desenha de cada vez: com milhares, a tela não abria no celular */
const ETIQUETAS_POR_VEZ = 50;

/** Lê o erro que a rota devolveu ({ erro }), ou o texto de reserva */
async function erroDa(res: Response, reserva: string): Promise<string> {
  const j = await res.json().catch(() => null);
  return (j && typeof j.erro === "string" && j.erro) || reserva;
}

const ROTULO_VINCULO: Record<string, string> = { vinculado: "Vinculados", nao: "Não vinculados" };

const hrefImprimir = (ids: string[]) => `/qrcodes/imprimir?ids=${ids.join(",")}`;

/** "Etiqueta riscada · Ana em 02/12/2026" (inativa ou cancelada); null quando não há o que contar */
function textoMotivo(x: QrItem): string | null {
  const ev = x.cancelamento ?? x.inativacao;
  if (!ev) return null;
  const quem = [ev.por, ev.em ? `em ${formatarData(ev.em)}` : null].filter(Boolean).join(" ");
  return [ev.motivo, quem].filter(Boolean).join(" · ") || null;
}

/**
 * Equipamentos › QR Codes, no padrão de lista: busca, filtros, tabela no desktop e cartões no celular (a
 * tela é usada em campo). Ver, selecionar e imprimir: quem tem QR Codes › visualizar. Gerar, vincular, desvincular,
 * inativar, reativar e CANCELAR: só QR Codes › gerenciar — a mesma permissão das rotas, que recusam de qualquer jeito.
 *
 * A seleção é a das ações em massa (components/acoes-massa): a barra traz Imprimir, Exportar, Inativar, Reativar e
 * Cancelar etiqueta, com motivo obrigatório, a contagem do que será afetado e o resultado item a item. O botão
 * Inativar/Reativar da LINHA abre o mesmo modal só com aquela etiqueta (um jeito só). Canceladas só aparecem no
 * filtro "Canceladas", sem ações (cancelamento não se desfaz).
 */
export function QrcodesClient({ lista, equipamentosLivres, proximoCodigo }: Props) {
  // Busca e filtros na URL (q, vinculo, status) e lembrados ao voltar (o mesmo das outras listas)
  const sp = useSearchParams();
  const { busca, setBusca, navegar } = useListagemUrl({ chave: "qrcodes", qAtual: sp.get("q") ?? "" });
  const [filtroVinculo, setFiltroVinculo] = useFiltroUrl("vinculo", navegar);
  const [filtroStatus, setFiltroStatus] = useFiltroUrl("status", navegar);
  // O MESMO filtro do servidor ("selecionar todos do filtro" em lib/acoes-massa/server)
  const filtrada = useMemo(
    () => filtrarQrcodes(lista, { vinculo: filtroVinculo, status: filtroStatus, q: busca }),
    [lista, filtroVinculo, filtroStatus, busca],
  );
  const ids = useMemo(() => filtrada.map((x) => x.id), [filtrada]);
  return (
    <SelecaoMassaProvider entidade="qrcodes" idsPagina={ids} total={filtrada.length}>
      <ConteudoQrcodes
        lista={lista} filtrada={filtrada} equipamentosLivres={equipamentosLivres} proximoCodigo={proximoCodigo}
        busca={busca} setBusca={setBusca} navegar={navegar}
        filtroVinculo={filtroVinculo} setFiltroVinculo={setFiltroVinculo} filtroStatus={filtroStatus} setFiltroStatus={setFiltroStatus}
      />
    </SelecaoMassaProvider>
  );
}

function ConteudoQrcodes({ lista, filtrada, equipamentosLivres, proximoCodigo, busca, setBusca, navegar, filtroVinculo, setFiltroVinculo, filtroStatus, setFiltroStatus }: Props & {
  filtrada: QrItem[]; busca: string; setBusca: (v: string) => void; navegar: (m: Record<string, string | null>) => void;
  filtroVinculo: string; setFiltroVinculo: (v: string) => void; filtroStatus: string; setFiltroStatus: (v: string) => void;
}) {
  const router = useRouter();
  const podeGerenciar = usePermissoes().pode("qrcodes", "gerenciar");
  const sel = useSelecaoMassa();
  const [modalGerar, setModalGerar] = useState(false);
  const [vinculando, setVinculando] = useState<QrItem | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pedido, setPedido] = useState<PedidoAcaoMassa | null>(null);

  const q = busca.trim().toLowerCase();
  const porId = useMemo(() => new Map(lista.map((x) => [x.id, x])), [lista]);
  // "N de M": M é o universo do filtro de status (canceladas à parte: não contam como etiquetas em uso)
  const emUso = lista.filter((x) => x.status !== "cancelado").length;
  const universo = filtroStatus === "cancelado" ? lista.length - emUso : emUso;
  // A lista aparece em lotes; a contagem, o filtro e "selecionar todos" continuam valendo para todas
  const lote = useLotes(filtrada.length, `${q}|${filtroVinculo}|${filtroStatus}`, { tamanho: ETIQUETAS_POR_VEZ });
  const naTela = useMemo(() => filtrada.slice(0, lote.mostrados), [filtrada, lote.mostrados]);
  // Imprimir: só as que não foram canceladas (etiqueta cancelada não se imprime)
  const paraImprimir = [...sel.selecionados].filter((id) => porId.get(id)?.status !== "cancelado");

  /** A contagem do que será afetado, no modal de confirmação (as mesmas regras do servidor) */
  const previa = (acao: AcaoItem, idsAcao: string[]) => {
    const linhas = previaAcaoQr(acao, idsAcao.map((id) => porId.get(id)).filter((x): x is QrItem => !!x));
    return (
      <ul className="space-y-0.5" data-previa-qr>
        {linhas.map((l, i) => <li key={i} className={i === 0 ? "font-semibold" : "text-ink-muted"}>{l}</li>)}
      </ul>
    );
  };

  /** Grava pela rota e só então atualiza a lista; recusado, avisa e deixa como está */
  async function gravar(item: QrItem, corpo: Record<string, unknown>, sucesso: string, falha: string) {
    setOcupado(item.id);
    try {
      const res = await fetch(`/api/qrcodes/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      if (!res.ok) { toast(await erroDa(res, falha), "erro"); return; }
      toast(sucesso);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  async function desvincular(item: QrItem) {
    if (!(await confirmar({
      titulo: `Desvincular a etiqueta ${item.codigo}?`,
      mensagem: `Fica livre para outro equipamento. ${item.equipamento?.nome ?? "O equipamento"} e o histórico não mudam.`,
      perigo: true, confirmarTexto: "Desvincular",
    }))) return;
    await gravar(item, { equipamentoId: null }, `Etiqueta ${item.codigo} desvinculada.`, "Não foi possível desvincular a etiqueta. Tente de novo.");
  }

  const selo = (x: QrItem) => (
    <span className={cn("inline-flex px-2 py-0.5 rounded-full text-xs font-medium",
      x.status === "ativo" ? "bg-ok-claro text-ok-texto" : x.status === "cancelado" ? "bg-atrasado-claro text-atrasado-texto" : "bg-surface-linha text-ink-muted")} data-status-qr>
      {x.status === "ativo" ? "Ativa" : x.status === "cancelado" ? "Cancelada" : "Inativa"}
    </span>
  );
  const equipamento = (x: QrItem) => x.equipamento
    ? <span className="text-ink">{x.equipamento.nome}{x.equipamento.local ? <span className="text-ink-muted"> · {x.equipamento.local}</span> : null}</span>
    : x.cancelamento?.equipamento
      ? <span className="text-ink-muted" data-era-equipamento>Era de {x.cancelamento.equipamento}</span>
      : <span className="text-ink-subtle">Não vinculado</span>;
  const motivo = (x: QrItem) => {
    const t = textoMotivo(x);
    return t ? <span className="text-ink-muted" data-motivo-qr>{t}</span> : <span className="text-ink-subtle">—</span>;
  };
  // No celular (uso em campo, com o dedo) a área de toque é de 44 px (QA-62, lib/listas/alvo-toque); no desktop, a linha continua baixa
  const btn = cn(ALVO_TOQUE, "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50 transition-colors disabled:opacity-40");
  // Cancelada: nenhuma ação (não imprime, não vincula, não volta)
  const acoes = (x: QrItem) => x.status === "cancelado" ? null : (
    <span className={cn("inline-flex items-center justify-end", ENTRE_ALVOS)} data-acoes-qr>
      <Link prefetch={false} href={hrefImprimir([x.id])} aria-label={`Imprimir ${x.codigo}`} title="Imprimir" className={btn} data-imprimir-qr={x.id}><Printer className="w-4 h-4" aria-hidden /></Link>
      {podeGerenciar && (x.equipamento ? (
        <button type="button" onClick={() => void desvincular(x)} disabled={ocupado === x.id} aria-label={`Desvincular ${x.codigo}`} title="Desvincular" className={btn} data-desvincular-qr={x.id}><Unlink className="w-4 h-4" aria-hidden /></button>
      ) : (
        <button type="button" onClick={() => setVinculando(x)} disabled={ocupado === x.id} aria-label={`Vincular ${x.codigo}`} title="Vincular a um equipamento" className={btn} data-vincular-qr={x.id}><Link2 className="w-4 h-4" aria-hidden /></button>
      ))}
      {podeGerenciar && (
        // O mesmo modal da ação em massa, só com esta etiqueta (motivo obrigatório para inativar)
        <button type="button" onClick={() => setPedido({ acao: x.ativo ? "inativar" : "reativar", ids: [x.id] })} disabled={ocupado === x.id}
          aria-label={`${x.ativo ? "Inativar" : "Reativar"} ${x.codigo}`} title={x.ativo ? "Inativar" : "Reativar"}
          className={cn(btn, x.ativo ? "hover:text-atrasado hover:bg-atrasado-claro" : "hover:text-ok-texto hover:bg-ok-claro")} data-alternar-qr={x.id}>
          {x.ativo ? <Ban className="w-4 h-4" aria-hidden /> : <RotateCcw className="w-4 h-4" aria-hidden />}
        </button>
      )}
    </span>
  );
  const caixa = (x: QrItem) => <CheckboxLinha id={x.id} rotulo={x.codigo} />;

  // Vínculo e Status no painel Filtros, com etiquetas (os mesmos parâmetros da URL de antes)
  const filtros: FiltroDef[] = [
    {
      id: "vinculo", label: "Vínculo", params: ["vinculo"], etiqueta: () => etiquetaDeOpcao("Vínculo", filtroVinculo, ROTULO_VINCULO),
      render: () => (
        <Select value={filtroVinculo} onChange={(e) => setFiltroVinculo(e.target.value)} aria-label="Vínculo" className="w-full" data-filtro-vinculo>
          <option value="">Todos</option>
          <option value="vinculado">{ROTULO_VINCULO.vinculado}</option>
          <option value="nao">{ROTULO_VINCULO.nao}</option>
        </Select>
      ),
    },
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => etiquetaDeOpcao("Situação", filtroStatus, FILTROS_STATUS_QR.map((f) => ({ value: f.valor, label: f.rotulo }))),
      render: () => (
        <Select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} aria-label="Situação" className="w-full" data-filtro-status>
          {FILTROS_STATUS_QR.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
        </Select>
      ),
    },
  ];

  return (
    <div className="space-y-4" data-qrcodes>
      <CabecalhoLista
        titulo="QR Codes" total={filtrada.length} ajuda={<Dica texto={AJUDA} rotulo="QR Codes" lado="direita" />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar etiquetas" rotulo="Pesquisar por código ou equipamento" atalho={false} />}
        filtros={<BotaoFiltros tela="qrcodes" filtros={filtros} navegar={navegar} />}
        novo={podeGerenciar ? <BotaoNovo rotulo="Gerar QR Codes" onClick={() => setModalGerar(true)} dados={{ "data-gerar-qr": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />

      <div className="card overflow-hidden">
        {filtrada.length === 0 ? (
          lista.length === 0
              ? <PrimeiraVez frase="Nenhum QR Code gerado." acao={podeGerenciar && <AcaoVazio rotulo="Gerar QR Codes" onClick={() => setModalGerar(true)} />} />
              : <SemResultado busca={q ? busca.trim() : undefined} onLimpar={() => { setBusca(""); navegar({ q: null, vinculo: null, status: null }); }} />
        ) : (
          <>
            {/* Celular: um cartão por etiqueta */}
            <div className="sm:hidden px-3 py-2 border-b border-surface-border flex items-center justify-between text-xs text-ink-muted">
              <label className="inline-flex items-center gap-2" data-selecionar-todos-celular><CheckboxPagina /> Selecionar todos</label>
              <span>{filtrada.length} de {universo}</span>
            </div>
            <ul className="sm:hidden divide-y divide-surface-border" data-cartoes>
              {naTela.map((x) => (
                <li key={x.id} data-cartao={x.id} className={cn("flex items-start gap-3 px-3 py-3", !x.ativo && "opacity-70")}>
                  <span className="pt-0.5">{caixa(x)}</span>
                  <div className="min-w-0 flex-1">
                    <p className={cn(PLANILHA.codigo, "text-ink")}>{x.codigo}</p>
                    <p className="text-sm break-words">{equipamento(x)}</p>
                    {textoMotivo(x) && <p className="text-xs break-words">{motivo(x)}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">{selo(x)}<span>{formatarData(x.criadoEm)}</span></div>
                  </div>
                  <div className="shrink-0 -mr-1">{acoes(x)}</div>
                </li>
              ))}
            </ul>
            <TabelaPro
              tela="qrcodes" quebra="sm" className="hidden sm:block" atributos={{ "data-tabela-qrcodes": true }}
              barra={<span data-contagem-qr>{filtrada.length} de {universo}</span>}
              colunas={COLUNAS.map((c) => (c.id === "sel" ? { ...c, cabecalho: <CheckboxPagina /> } : c))}
              linhas={naTela.map((x) => ({
                id: x.id, atributos: { "data-qr": x.id }, classe: x.ativo ? undefined : "opacity-70",
                titulos: {
                  equipamento: x.equipamento ? `${x.equipamento.nome}${x.equipamento.local ? ` · ${x.equipamento.local}` : ""}` : undefined,
                  motivo: textoMotivo(x) ?? undefined,
                },
                celulas: {
                  sel: caixa(x), codigo: <span className={cn(PLANILHA.codigo, "text-ink")}>{x.codigo}</span>, equipamento: equipamento(x), status: selo(x), motivo: motivo(x),
                  criado: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(x.criadoEm)}</span>, acoes: acoes(x),
                },
              }))}
            />
            <VerMaisLote {...lote} className="px-3 py-2 border-t border-surface-border" />
          </>
        )}
      </div>

      {/* Ações em massa (e a da linha, pelo `pedido`). Imprimir fica na barra: vale para quem só visualiza também */}
      <BarraAcoesMassa
        previa={previa} pedido={pedido} onPedidoFechado={() => setPedido(null)}
        extra={(
          <button type="button" onClick={() => router.push(hrefImprimir(paraImprimir))} disabled={paraImprimir.length === 0} data-imprimir-selecionados
            title={paraImprimir.length < sel.selecionados.size ? "Etiqueta cancelada não se imprime" : undefined}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium disabled:opacity-50">
            <Printer className="w-4 h-4" aria-hidden /> Imprimir ({paraImprimir.length})
          </button>
        )}
      />

      <ModalGerar aberto={modalGerar} onFechar={() => setModalGerar(false)} proximoCodigo={proximoCodigo} onPronto={(n) => { setModalGerar(false); toast(n === 1 ? "1 QR Code gerado." : `${n} QR Codes gerados.`); router.refresh(); }} />
      <ModalVincular
        item={vinculando} equipamentos={equipamentosLivres} onFechar={() => setVinculando(null)}
        onPronto={(codigo) => { setVinculando(null); toast(`Etiqueta ${codigo} vinculada.`); router.refresh(); }}
      />
    </div>
  );
}

function ModalGerar({ aberto, onFechar, onPronto, proximoCodigo }: { aberto: boolean; onFechar: () => void; onPronto: (quantidade: number) => void; proximoCodigo: string }) {
  const [quantidade, setQuantidade] = useState(10);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");

  // O próximo vem do servidor (contador de Configurações › Numeração): a prévia só continua a sequência
  const proximo = useMemo(() => {
    const partes = proximoCodigo.split("-");
    const seq = Number(partes.pop()) || 1; // o sequencial é o que vem depois do último hífen (QR-104)
    return { prefixo: `${partes.join("-")}-`, seq };
  }, [proximoCodigo]);

  const previa = useMemo(() => {
    const n = Math.min(Math.max(quantidade, 1), 3);
    return Array.from({ length: n }, (_, i) => `${proximo.prefixo}${proximo.seq + i}`);
  }, [quantidade, proximo]);

  async function gerar() {
    setErro(""); setGerando(true);
    try {
      const res = await fetch("/api/qrcodes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantidade }) });
      if (!res.ok) { setErro(await erroDa(res, "Não foi possível gerar os QR Codes. Tente de novo.")); return; }
      onPronto(quantidade);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGerando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Gerar QR Codes" tamanho="sm">
      <div className="space-y-4" data-modal-gerar>
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-2.5" data-erro-gerar>{erro}</div>}
        <label className="block">
          <span className="block text-sm font-medium text-ink mb-1.5">Quantidade (1 a 100)</span>
          <Input type="number" inputMode="numeric" min={1} max={100} value={quantidade} data-quantidade
            onChange={(e) => setQuantidade(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
        <div className="bg-surface-alt rounded-lg p-3 text-sm" data-previa-codigos>
          <p className="text-ink-muted text-xs mb-1.5">Códigos que serão gerados</p>
          <ul className="font-mono text-ink space-y-0.5">
            {previa.map((c) => <li key={c}>{c}</li>)}
            {quantidade > 3 && <li className="text-ink-subtle">… até {`${proximo.prefixo}${proximo.seq + quantidade - 1}`}</li>}
          </ul>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={gerar} loading={gerando} data-confirmar-gerar>Gerar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalVincular({ item, equipamentos, onFechar, onPronto }: { item: QrItem | null; equipamentos: { id: string; nome: string }[]; onFechar: () => void; onPronto: (codigo: string) => void }) {
  const [equipamentoId, setEquipamentoId] = useState("");
  const [pesquisa, setPesquisa] = useState("");
  const termo = semAcento(pesquisa);
  const achados = termo ? equipamentos.filter((e) => semAcento(e.nome).includes(termo)) : equipamentos;
  const limpar = () => { setErro(""); setEquipamentoId(""); setPesquisa(""); };
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function vincular() {
    if (!item) return;
    if (!equipamentoId) { setErro("Selecione um equipamento."); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/qrcodes/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoId }) });
      if (!res.ok) { setErro(await erroDa(res, "Não foi possível vincular a etiqueta. Tente de novo.")); return; }
      limpar();
      onPronto(item.codigo);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto={!!item} onFechar={() => { limpar(); onFechar(); }} titulo={item ? `Vincular a etiqueta ${item.codigo}` : "Vincular a etiqueta"} tamanho="sm">
      <div className="space-y-4" data-modal-vincular>
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-2.5" data-erro-vincular>{erro}</div>}
        {equipamentos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum equipamento sem QR Code." data-sem-equipamentos />
        ) : (
          // Lista dentro do próprio diálogo (um seletor suspenso ficava cortado pela moldura no celular)
          <div>
            <Input value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} placeholder="Pesquisar equipamento sem QR Code" aria-label="Pesquisar equipamento sem QR Code" data-pesquisa-equipamento />
            <ul role="listbox" aria-label="Equipamentos sem QR Code" className="mt-2 max-h-56 overflow-y-auto border border-surface-border rounded-lg divide-y divide-surface-border" data-opcoes-equipamento>
              {achados.length === 0 && <li><SemResultado compacto busca={pesquisa.trim()} rotulo="Limpar pesquisa" onLimpar={() => setPesquisa("")} /></li>}
              {achados.slice(0, LIMITE_OPCOES).map((e) => (
                <li key={e.id}>
                  <button type="button" role="option" aria-selected={e.id === equipamentoId} onClick={() => { setEquipamentoId(e.id); setErro(""); }} data-opcao-equipamento={e.id}
                    className={cn("w-full text-left px-3 py-2 text-sm hover:bg-primary-50", e.id === equipamentoId ? "bg-primary-50 text-primary-700 font-medium" : "text-ink")}>
                    {e.nome}
                  </button>
                </li>
              ))}
            </ul>
            {achados.length > LIMITE_OPCOES && <p className="mt-1 text-xs text-ink-muted" data-mais-opcoes>Mostrando {LIMITE_OPCOES} de {achados.length}. Refine a pesquisa.</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { limpar(); onFechar(); }}>Cancelar</Button>
          <Button onClick={vincular} loading={salvando} disabled={equipamentos.length === 0} data-confirmar-vincular>Vincular</Button>
        </div>
      </div>
    </Modal>
  );
}
