"use client";

import { semAcento } from "@/lib/listagem";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, FileText, Pencil, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { BotaoNovo, CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { FiltroCanceladosUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { FormDocumento, documentoVazio, type Pessoa, type ValoresDocumento } from "@/components/documentos-empresa/form-documento";
import { AVISO_DIAS_PADRAO, ROTULO_SITUACAO, textoValidade, type SituacaoDocumento } from "@/lib/documentos-empresa/regras";
import { GRUPOS_DOCUMENTO, ROTULO_GRUPO, TIPOS_COM_SITE, TIPOS_DOCUMENTO, tipoDocumento } from "@/lib/documentos-empresa/tipos";
import type { ConfigDocumentos, DocumentoLinha } from "@/lib/documentos-empresa/servidor";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

export const TOM_SITUACAO: Record<SituacaoDocumento, TomStatus> = { VALIDO: "ok", VENCENDO: "atencao", VENCIDO: "atrasado", SEM_VALIDADE: "previsto", ANTERIOR: "previsto" };
export const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

interface Dados { documentos: DocumentoLinha[]; config: ConfigDocumentos; pessoas: Pessoa[] }
type Formulario = { titulo: string; valores: ValoresDocumento };

/**
 * Documentos da empresa (Licitações, fase 1): a lista por grupo (como o edital pede a habilitação), a situação da
 * validade, o Emitir (abre o site oficial), o arquivo, renovar, editar e excluir. Emissão MANUAL: a pessoa baixa no
 * site, anexa e informa a validade; o sistema avisa antes de vencer (Pendências).
 */
export function DocumentosEmpresaTela({ podeCriar, podeEditar, podeExcluir }: { podeCriar: boolean; podeEditar: boolean; podeExcluir: boolean }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  // "Mostrar anteriores" fica na URL (?anteriores=1): filtro único, à vista no alto da lista
  const anteriores = sp.get("anteriores") === "1";
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v) q.set(k, v); else q.delete(k); }
    router.replace(q.size ? `${caminho}?${q}` : caminho, { scroll: false });
  };
  const filtros: FiltroDef[] = [
    { id: "anteriores", label: "Anteriores", params: ["anteriores"], etiqueta: () => "Com os anteriores", render: () => <FiltroCanceladosUrl navegar={navegar} param="anteriores" rotulo="Mostrar anteriores" /> },
  ];
  const [form, setForm] = useState<Formulario | null>(null);
  const [sites, setSites] = useState<{ avisoDias: string; sites: Record<string, string> } | null>(null);
  const [errosSites, setErrosSites] = useState<Record<string, string>>({});
  const [salvandoSites, setSalvandoSites] = useState(false);

  const carregar = useCallback(async () => {
    setErroLista(null);
    const r = await fetch(`/api/documentos-empresa${anteriores ? "?anteriores=1" : ""}`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r) { setDados(null); setErroLista("Sem conexão: os documentos não foram carregados. Tente de novo."); return; }
    if (!r.ok || !Array.isArray(d?.documentos)) { setDados(null); setErroLista(d?.erro ?? "Não foi possível carregar os documentos. Tente de novo."); return; }
    setDados(d);
  }, [anteriores]);
  useEffect(() => { void carregar(); }, [carregar]);

  const filtrados = useMemo(() => {
    const t = semAcento(texto);
    return (dados?.documentos ?? []).filter((d) => !t || [d.nome, d.numero ?? "", d.responsavelNome ?? ""].some((x) => semAcento(x).includes(t)));
  }, [dados, texto]);
  // Os tipos que quase todo edital pede e ainda não estão cadastrados
  const faltam = useMemo(() => {
    if (!dados) return [];
    const tem = new Set(dados.documentos.map((d) => d.tipo));
    return TIPOS_DOCUMENTO.filter((t) => t.padrao && !tem.has(t.id));
  }, [dados]);

  const novo = (tipo = "") => setForm({ titulo: "Novo documento", valores: documentoVazio(tipo) });
  const editar = (d: DocumentoLinha) => setForm({
    titulo: "Editar documento",
    valores: { id: d.id, tipo: d.tipo, nome: d.tipo === "OUTRO" ? d.nome : "", numero: d.numero ?? "", emitidoEm: d.emitidoEm ?? "", validoAte: d.validoAte ?? "", responsavelId: d.responsavelId ?? "", observacao: d.observacao ?? "", arquivoNome: d.arquivo?.nome ?? null },
  });
  const renovar = (d: DocumentoLinha) => setForm({
    titulo: "Renovar documento",
    valores: { ...documentoVazio(d.tipo), nome: d.tipo === "OUTRO" ? d.nome : "", responsavelId: d.responsavelId ?? "", renovaId: d.id },
  });

  // Vindo da habilitação da licitação: ?novo=TIPO abre o cadastro do tipo; ?renovar=ID, a renovação. Abre uma vez e
  // tira o pedido da URL (voltar ou recarregar não reabre)
  const pedidoUrl = sp.get("novo") ?? sp.get("renovar");
  useEffect(() => {
    if (!dados || !pedidoUrl) return;
    const tipo = sp.get("novo");
    const doc = sp.get("renovar") ? dados.documentos.find((d) => d.id === sp.get("renovar")) : null;
    if (podeCriar && tipo && TIPOS_DOCUMENTO.some((t) => t.id === tipo)) novo(tipo);
    else if (podeCriar && doc) renovar(doc);
    navegar({ novo: null, renovar: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, pedidoUrl]);

  async function excluir(d: DocumentoLinha) {
    const ok = await confirmar({ titulo: "Excluir documento", mensagem: `Excluir "${d.nome}" e o arquivo dele? Esta ação não pode ser desfeita.`, confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/documentos-empresa/${d.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("Documento excluído."); await carregar();
  }

  function abrirSites() {
    if (!dados) return;
    setErrosSites({});
    setSites({ avisoDias: String(dados.config.avisoDias), sites: { ...dados.config.sites } });
  }
  async function salvarSites() {
    if (!sites) return;
    setSalvandoSites(true); setErrosSites({});
    const r = await fetch("/api/documentos-empresa/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sites) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSalvandoSites(false);
    if (!r?.ok) { setErrosSites({ geral: d?.erro ?? "Não foi possível salvar. Tente de novo.", ...(d?.campos ?? {}) }); return; }
    setSites(null); toast("Configuração salva."); await carregar();
  }

  return (
    <div className="space-y-4" data-documentos-empresa-tela>
      <CabecalhoLista
        titulo="Documentos da empresa" total={dados ? filtrados.length : undefined}
        busca={<CampoBusca valor={texto} onChange={setTexto} placeholder="Pesquisar documentos" rotulo="Nome, número ou responsável" atalho={false} />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />}
        maisAcoes={podeEditar ? <MaisAcoes acoes={[{ id: "sites", rotulo: "Avisos e sites de emissão", icone: Settings2, onClick: abrirSites, desabilitado: dados ? null : "Carregando os documentos", dados: { "data-sites-emissao": "" } }]} /> : null}
        novo={podeCriar ? <BotaoNovo rotulo="Novo documento" onClick={() => novo()} dados={{ "data-novo-documento": "" }} /> : null}
      />
      <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} />

      {podeCriar && faltam.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm" data-faltam>
          <span className="text-ink-muted">Faltam:</span>
          {faltam.map((t) => (
            <button key={t.id} type="button" onClick={() => novo(t.id)} className="rounded-full border border-dashed border-surface-border px-2.5 py-0.5 text-xs text-ink hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-acento" data-falta={t.id}>
              {t.nome}
            </button>
          ))}
        </div>
      )}

      {erroLista !== null && <ErroAoCarregar oque="os documentos" motivo={erroLista} onTentar={() => void carregar()} />}
      {dados && !filtrados.length && <div className="card">
          {dados.documentos.length > 0
            ? <SemResultado busca={texto.trim()} onLimpar={() => { setTexto(""); navegar(Object.fromEntries(filtros.flatMap((x) => x.params).map((k) => [k, null]))); }} data-sem-documentos />
            : <PrimeiraVez frase="Nenhum documento cadastrado." acao={podeCriar && <AcaoVazio rotulo="Novo documento" onClick={() => novo()} />} data-sem-documentos />}
        </div>}

      {GRUPOS_DOCUMENTO.map((g) => {
        const doGrupo = filtrados.filter((d) => d.grupo === g);
        if (!doGrupo.length) return null;
        return (
          <section key={g} className="space-y-1.5" data-grupo={g}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{ROTULO_GRUPO[g]}</h2>
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-card">
              {doGrupo.map((d) => (
                <li key={d.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm ${d.situacao === "ANTERIOR" ? "opacity-70" : ""}`} data-documento={d.tipo} data-id={d.id}>
                  <span className="min-w-0 flex-1 basis-full sm:basis-56">
                    <span className="font-medium text-ink">{d.nome}</span>
                    {d.numero && <span className="text-ink-muted"> · {d.numero}</span>}
                    <span className="block text-xs text-ink-muted">
                      {[d.emitidoEm && `Emitido em ${dataBr(d.emitidoEm)}`, d.validoAte && `válido até ${dataBr(d.validoAte)}`, d.responsavelNome].filter(Boolean).join(" · ") || "Sem datas"}
                    </span>
                  </span>
                  <span className="ml-auto flex items-center gap-1">
                    <StatusPill tom={TOM_SITUACAO[d.situacao]} tamanho="sm" className="mr-1" data-situacao={d.situacao}>
                      {d.situacao === "VENCENDO" || d.situacao === "VENCIDO" ? textoValidade(d.dias) : ROTULO_SITUACAO[d.situacao]}
                    </StatusPill>
                    {d.site && d.situacao !== "ANTERIOR" && (
                      <a href={d.site} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-acento hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-acento" data-emitir={d.tipo}>
                        <ExternalLink className="h-3.5 w-3.5" /> Emitir
                      </a>
                    )}
                    <MenuAcoes rotulo={`Ações de ${d.nome}`}>
                      {(fechar) => (
                        <>
                          {d.arquivo
                            ? <ItemMenu id="arquivo" icone={FileText} href={`/api/documentos-empresa/${d.id}/arquivo?inline=1`} novaAba>Ver o arquivo</ItemMenu>
                            : <ItemMenu id="arquivo" icone={FileText} desabilitado motivo="Sem arquivo anexado">Ver o arquivo</ItemMenu>}
                          {podeCriar && d.situacao !== "ANTERIOR" && <ItemMenu id="renovar" icone={RefreshCw} onClick={() => { fechar(); renovar(d); }}>Renovar</ItemMenu>}
                          {podeEditar && <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); editar(d); }}>Editar</ItemMenu>}
                          {podeExcluir && (
                            <>
                              <SeparadorMenu />
                              <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(d); }}>Excluir</ItemMenu>
                            </>
                          )}
                        </>
                      )}
                    </MenuAcoes>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.titulo ?? ""} tamanho="lg">
        {form && dados && (
          <FormDocumento inicial={form.valores} pessoas={dados.pessoas} sites={dados.config.sites}
            onSalvo={async () => { const msg = form.valores.id ? "Documento salvo." : form.valores.renovaId ? "Documento renovado." : "Documento cadastrado."; setForm(null); toast(msg); await carregar(); }}
            onCancelar={() => setForm(null)} />
        )}
      </Modal>

      <Modal aberto={!!sites} onFechar={() => setSites(null)} titulo="Avisos e sites de emissão" tamanho="lg">
        {sites && (
          <div className="space-y-3" data-form-sites>
            <label className="flex max-w-[12rem] flex-col gap-1 text-sm font-medium text-ink">Avisar (dias antes)
              <Input value={sites.avisoDias} onChange={(e) => setSites({ ...sites, avisoDias: e.target.value })} inputMode="numeric" data-campo-aviso-dias />
              {errosSites.avisoDias && <span role="alert" className="text-xs font-normal text-atrasado-texto">{errosSites.avisoDias}</span>}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {TIPOS_COM_SITE.map((id) => {
                const t = tipoDocumento(id)!;
                return (
                  <label key={id} className="flex flex-col gap-1 text-sm font-medium text-ink">{t.nome}
                    <Input value={sites.sites[id] ?? ""} onChange={(e) => setSites({ ...sites, sites: { ...sites.sites, [id]: e.target.value } })}
                      placeholder={t.site ?? "https://"} inputMode="url" data-campo-site={id} />
                    {errosSites[`sites.${id}`] && <span role="alert" className="text-xs font-normal text-atrasado-texto">{errosSites[`sites.${id}`]}</span>}
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-ink-muted">Vazio usa o site oficial padrão, quando existe.</p>
            {errosSites.geral && <p role="alert" className="text-sm text-atrasado-texto">{errosSites.geral}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <VoltarAoPadrao disabled={salvandoSites} aplicar={() => { setErrosSites({}); setSites({ avisoDias: String(AVISO_DIAS_PADRAO), sites: {} }); }} />
              <Button variant="ghost" size="sm" onClick={() => setSites(null)} disabled={salvandoSites}>Cancelar</Button>
              <Button size="sm" onClick={salvarSites} loading={salvandoSites} data-salvar-sites>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
