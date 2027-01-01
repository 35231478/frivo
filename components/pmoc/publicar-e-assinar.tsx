"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, MessageCircle, Send } from "lucide-react";
import { AvisoArtSemUso } from "@/components/arts/aviso-sem-uso";
import { CampoArt } from "@/components/arts/campo-art";
import type { RtOpcao } from "@/components/arts/form-art";
import { RESPONSAVEL_TECNICO } from "@/components/cadastro-rapido/definicoes";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { CampoExecutor, decodificarExecutor, useOpcoesExecutor } from "@/components/pmoc/pmoc-executor-campo";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { chaveDoAlvo, type AvisoSemUso } from "@/lib/arts/sem-uso";
import { andamentoDosPlanos, type LocalDoContrato } from "@/lib/pmoc-do-contrato";
import { numeroArt } from "@/lib/arts/rotulo";
import { rotuloRt } from "@/lib/rt/registro";
import { formatarData } from "@/lib/utils";

/**
 * PMOC do zero: publicar todos os rascunhos do contrato (a ART e o RT, se faltarem, informados uma vez só) e pedir a
 * assinatura do cliente por um link que vale para todos os planos. Na proposta convertida e na aba do contrato.
 */
export function PublicarEAssinar({ contratoId, clienteId, locais, aoEscolher }: {
  contratoId: string; clienteId: string; locais: LocalDoContrato[];
  /** O que já foi escolhido aqui e ainda não foi para os planos: a lista para de dizer que falta */
  aoEscolher?: (e: { art: boolean; rt: boolean }) => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { rascunhos, publicados, artAConfirmar, faltaArt, faltaRt, semExecutor, semAssinatura } = andamentoDosPlanos(locais);
  const [art, setArt] = useState<{ id: string | null; numero: string | null }>({ id: null, numero: null });
  const [rt, setRt] = useState("");
  const [rts, setRts] = useState<RtOpcao[] | null>(null);
  const [executor, setExecutor] = useState("");
  const opcoesExecutor = useOpcoesExecutor(null, semExecutor);
  const [feitos, setFeitos] = useState<number | null>(null);
  const [falhas, setFalhas] = useState<{ nome: string; erro: string }[]>([]);
  const [erro, setErro] = useState("");
  const [pedindo, setPedindo] = useState<"LINK" | "WHATSAPP" | null>(null);
  const [arts, setArts] = useState<AvisoSemUso[]>([]);
  const ocupado = useRef(false);
  useEffect(() => { aoEscolher?.({ art: !!art.id, rt: !!rt }); }, [aoEscolher, art.id, rt]);

  useEffect(() => {
    if (!faltaRt) return;
    let vivo = true;
    fetch("/api/arts?rts=1").then((r) => (r.ok ? r.json() : [])).catch(() => []).then((l) => { if (vivo) setRts(Array.isArray(l) ? l : []); });
    return () => { vivo = false; };
  }, [faltaRt]);

  async function publicar() {
    if (ocupado.current) return;
    setErro(""); setFalhas([]);
    if (faltaArt && !art.id) { setErro("Informe a ART para publicar."); return; }
    if (faltaRt && !rt) { setErro("Informe o responsável técnico para publicar."); return; }
    ocupado.current = true;
    try {
      const n = rascunhos.length, numeroDaArt = art.numero ?? rascunhos.find((p) => p.artDoContrato?.alcanca)?.artDoContrato?.numero;
      if (!(await confirmar({ mensagem: `${n === 1 ? "Publicar o plano" : `Publicar os ${n} planos`}${numeroDaArt ? ` com a ART ${numeroArt(numeroDaArt)}` : ""}? As OS do cronograma são geradas na agenda.`, confirmarTexto: "Publicar" }))) return;
      setFeitos(0);
      const c = await fetch("/api/pmocs/do-contrato/completar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoId, artId: art.id, responsavelTecnicoId: rt || null,
        ...(executor && { tecnicoPadraoId: decodificarExecutor(executor).tecnicoId, equipePadraoId: decodificarExecutor(executor).equipeId }) }) });
      if (!c.ok) { setErro((await c.json().catch(() => ({}))).erro ?? "Não foi possível publicar os planos. Tente de novo."); return; }
      // Um de cada vez: 50 locais não estouram o tempo do pedido, e o que falhar não segura os outros
      let ok = 0, os = 0; const ruins: { nome: string; erro: string }[] = [], paradas = new Map<string, AvisoSemUso>();
      for (const [i, p] of rascunhos.entries()) {
        const r = await fetch("/api/pmocs/do-contrato/publicar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pmocId: p.id }) }).catch(() => null);
        const d = await r?.json().catch(() => ({})) ?? {};
        if (r?.ok) { ok++; os += d.osGeradas ?? 0; for (const a of (d.artsSemUso ?? []) as AvisoSemUso[]) paradas.set(chaveDoAlvo(a), a); } else ruins.push({ nome: p.nome, erro: d.erro ?? "Sem conexão. Tente de novo." });
        setFeitos(i + 1);
      }
      setFalhas(ruins); setArts([...paradas.values()]);
      if (ok) toast(`${ok === 1 ? "1 plano publicado" : `${ok} planos publicados`}, ${os === 1 ? "1 OS gerada" : `${os} OS geradas`}.`);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { ocupado.current = false; setFeitos(null); }
  }

  async function assinatura(canal: "LINK" | "WHATSAPP") {
    if (ocupado.current) return;
    ocupado.current = true; setErro(""); setPedindo(canal);
    const aba = canal === "WHATSAPP" ? abaPendente() : null; // abre já no clique: depois da espera, o navegador bloquearia
    try {
      const r = await fetch("/api/pmocs/do-contrato/assinatura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { aba?.fechar(); setErro(d.erro ?? "Não foi possível gerar o link. Tente de novo."); return; }
      if (aba) { aba.ir(d.whatsappUrl); toast(d.para ? `Conversa aberta com ${d.para}.` : "WhatsApp aberto: escolha o contato do cliente.", d.para ? "sucesso" : "info"); return; }
      try { await navigator.clipboard.writeText(d.url); toast("Link copiado."); } catch { setErro(`Copie o link: ${d.url}`); }
    } catch { aba?.fechar(); setErro("Sem conexão. Tente de novo."); } finally { ocupado.current = false; setPedindo(null); }
  }

  // A ART que ficou sem plano vigente com esta publicação: o Frivo avisa, quem encerra é a pessoa
  const aviso = <AvisoArtSemUso avisos={arts} podeEditar={pode("clientes", "editar")} aoMudar={() => router.refresh()} />;
  if (!rascunhos.length && !semAssinatura.length) return aviso;
  const n = rascunhos.length;
  return (<>
    {aviso}
    <div className="space-y-3 rounded-lg border border-surface-border bg-surface-alt p-3" data-publicar-e-assinar>
      {n > 0 && (
        <div className="space-y-3" data-publicar-planos={n}>
          {(faltaArt || faltaRt || semExecutor) && (
            <FormGrid cols={2}>
              {faltaArt && (
                <FormField label={artAConfirmar ? "ART da nova vigência" : "ART"} required
                  dica={artAConfirmar ? "Cada vigência tem a sua ART. Para usar a mesma do plano anterior, confirme aqui." : "Uma vez só: vai para o contrato e para todos os planos que ainda estão sem ART."}>
                  <div>
                    <CampoArt clienteId={clienteId} artId={art.id} onChange={(id, numero) => setArt({ id, numero })} />
                    {artAConfirmar && !art.id && (artAConfirmar.termino
                      ? <p className="mt-1 text-xs text-atencao-texto" data-art-nao-alcanca>A ART {numeroArt(artAConfirmar.numero)} do contrato termina em {formatarData(artAConfirmar.termino)}, antes desta vigência.</p>
                      : <button type="button" className="mt-1 block min-h-6 text-left text-xs font-medium text-primary-600 hover:underline" onClick={() => setArt({ id: artAConfirmar.id, numero: artAConfirmar.numero })} data-confirmar-art>
                          Usar a ART do contrato: {numeroArt(artAConfirmar.numero)}, sem término
                        </button>)}
                  </div>
                </FormField>
              )}
              {faltaRt && (
                <FormField label="Responsável técnico" required dica="Uma vez só: vai para o contrato e para todos os planos que ainda estão sem.">
                  <div data-rt-dos-planos>
                    <SelectCadastroRapido value={rt} onChange={setRt} placeholder={rts ? "Selecione..." : "Carregando..."} opcoes={(rts ?? []).map((t) => ({ value: t.id, label: rotuloRt(t) }))}
                      entidade={RESPONSAVEL_TECNICO.entidade} campos={RESPONSAVEL_TECNICO.campos} campoBusca="nome" permissao={RESPONSAVEL_TECNICO.permissao} linkCadastroCompleto={RESPONSAVEL_TECNICO.link}
                      criar={async (v) => {
                        const t = await RESPONSAVEL_TECNICO.criar(v);
                        setRts((l) => [...(l ?? []), t].sort((a, b) => a.nome.localeCompare(b.nome)));
                        setRt(t.id);
                        return { value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) };
                      }} />
                  </div>
                </FormField>
              )}
              {semExecutor && (
                <FormField label="Quem executa as OS do cronograma" dica="Vai para os planos que ainda estão sem técnico nem equipe. Em branco, as OS nascem sem responsável e a escolha fica para cada uma.">
                  <div data-executor-dos-planos>
                    <CampoExecutor rotulo="Quem executa as OS do cronograma" valor={executor} onChange={setExecutor} opcoes={opcoesExecutor} vazio="Ninguém (atribuir na OS)" />
                  </div>
                </FormField>
              )}
            </FormGrid>
          )}
          <Button type="button" variant="primary" loading={feitos !== null} onClick={() => void publicar()} data-publicar-todos>
            <Send className="h-4 w-4" aria-hidden /> {feitos !== null ? `Publicando ${Math.min(feitos + 1, n)} de ${n}` : n === 1 ? "Publicar o plano" : `Publicar os ${n} planos`}
          </Button>
        </div>
      )}
      {falhas.length > 0 && (
        <ul className="space-y-1 text-sm text-atrasado-texto" role="alert" data-falhas-publicar={falhas.length}>
          {falhas.map((f) => <li key={f.nome}><span className="font-medium">{f.nome}:</span> {f.erro}</li>)}
        </ul>
      )}
      {semAssinatura.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-pedir-assinatura={semAssinatura.length}>
          <span className="flex items-center gap-1 text-sm text-ink">
            {semAssinatura.length === publicados.length ? "Assinatura do cliente pendente" : `Assinatura pendente em ${semAssinatura.length} de ${publicados.length}`}
            <Dica rotulo="Assinatura do cliente" texto="Um link só para todos os planos publicados do contrato: o cliente confere os documentos e assina uma vez. Opcional; não substitui a assinatura no documento impresso." />
          </span>
          <Button type="button" size="sm" variant="secondary" loading={pedindo === "WHATSAPP"} disabled={!!pedindo} onClick={() => void assinatura("WHATSAPP")} data-assinatura-whatsapp><MessageCircle className="h-3.5 w-3.5" aria-hidden /> Enviar por WhatsApp</Button>
          <Button type="button" size="sm" variant="secondary" loading={pedindo === "LINK"} disabled={!!pedindo} onClick={() => void assinatura("LINK")} data-assinatura-link><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar link</Button>
        </div>
      )}
      {erro && <p role="alert" className="break-words text-sm text-atrasado-texto" data-erro-publicar>{erro}</p>}
    </div>
  </>);
}
