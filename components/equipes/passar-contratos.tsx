"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { CaixaOsFuturas } from "@/components/ui/caixa-os-futuras";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { plural } from "@/lib/texto/plural";
import { ComoFica } from "@/components/equipes/carga-equipe";
import { DETALHE_FUTURAS, DETALHE_VISITAS, LOTE_CONTRATOS, textoLevarFuturas, textoLevarVisitas, textoMovidos, type ResultadoMover, type VisitasDeQuemSai } from "@/lib/equipes/contratos-da-equipe";

const ROTA = "/api/equipes/contratos/mover";
const enviar = async (corpo: unknown, falha = "Não foi possível passar os contratos. Tente de novo.") => {
  const r = await fetch(ROTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.erro ?? falha);
  return d;
};
const semRede = (e: unknown) => (e instanceof TypeError ? "Sem conexão. Tente de novo." : (e as Error).message);

/**
 * Manda os contratos em lotes pequenos: o que já foi fica gravado, e tentar de novo segue de onde parou (o contrato que já
 * está na equipe não muda). `inativando`: as visitas atrasadas não iniciadas vão junto com as futuras.
 */
export async function passarContratos(ids: string[], para: string | null, levarFuturas: boolean, andou?: (feitos: number) => void, inativando = false): Promise<ResultadoMover> {
  const r: ResultadoMover = { contratos: 0, os: 0, ficaram: [] };
  for (let i = 0; i < ids.length; i += LOTE_CONTRATOS) {
    const d: ResultadoMover = await enviar({ contratoIds: ids.slice(i, i + LOTE_CONTRATOS), para, levarFuturas, ...(inativando && { levarAtrasadas: true }) });
    r.contratos += d.contratos; r.os += d.os; r.ficaram.push(...d.ficaram);
    if (d.visitas) r.visitas = { atrasadas: (r.visitas?.atrasadas ?? 0) + d.visitas.atrasadas, futuras: (r.visitas?.futuras ?? 0) + d.visitas.futuras };
    andou?.(Math.min(i + LOTE_CONTRATOS, ids.length));
  }
  return r;
}

const LOTE_CONTAGEM = 500;
const NENHUMA_VISITA: VisitasDeQuemSai = { atrasadas: 0, futuras: 0 };
/**
 * Quantas OS futuras iriam junto; `inativando`, quantas visitas atrasadas e quantas futuras (`visitas`). Enquanto conta, ou se a contagem falhou, a tela não deixa passar: senão os contratos
 * mudariam sem as OS e sem aviso.
 */
export function useFuturasDosContratos(ids: string[], para: string, inativando = false): { n: number | null; visitas: VisitasDeQuemSai; contando: boolean; erro: string; recontar: () => void } {
  const chave = ids.join(","), pergunta = para && chave ? `${para}|${chave}` : "";
  const [r, setR] = useState<{ pergunta: string; n: number | null; visitas: VisitasDeQuemSai; erro: string }>({ pergunta: "", n: null, visitas: NENHUMA_VISITA, erro: "" });
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!pergunta) return;
    let vivo = true;
    const espera = setTimeout(async () => {
      try {
        const todos = chave.split(",");
        let n = 0;
        const visitas = { ...NENHUMA_VISITA };
        for (let i = 0; i < todos.length; i += LOTE_CONTAGEM) {
          const d = await enviar({ contratoIds: todos.slice(i, i + LOTE_CONTAGEM), para, simular: true, ...(inativando && { levarAtrasadas: true }) }, "Tente de novo em instantes.");
          if (inativando) { visitas.atrasadas += d.atrasadas; visitas.futuras += d.futuras; n = visitas.atrasadas + visitas.futuras; } else n += d.n;
        }
        if (vivo) setR({ pergunta, n, visitas, erro: "" });
      } catch (e) { if (vivo) setR({ pergunta, n: null, visitas: NENHUMA_VISITA, erro: semRede(e) }); }
    }, 250);
    return () => { vivo = false; clearTimeout(espera); };
  }, [pergunta, chave, para, inativando, tentativa]);
  const atual = r.pergunta === pergunta;
  return { n: atual && pergunta ? r.n : null, visitas: atual ? r.visitas : NENHUMA_VISITA, contando: !!pergunta && !atual, erro: atual && pergunta ? r.erro : "", recontar: () => { setR({ pergunta: "", n: null, visitas: NENHUMA_VISITA, erro: "" }); setTentativa((x) => x + 1); } };
}

interface Destino { id: string; nome: string }
/** As equipes ativas, para o destino; ao inativar um colaborador, também os colaboradores ativos ("t:<id>") */
function useDestinos(comColaboradores: boolean) {
  const [l, setL] = useState<{ equipes: Destino[]; colaboradores: Destino[] }>({ equipes: [], colaboradores: [] });
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setFalhou(false);
    const lista = (url: string, prefixo = ""): Promise<Destino[]> =>
      fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: Destino[]) => d.map((x) => ({ id: prefixo + x.id, nome: x.nome })));
    Promise.all([lista("/api/equipes?resumo=1"), comColaboradores ? lista("/api/tecnicos", "t:") : []])
      .then(([equipes, colaboradores]) => { if (vivo) setL({ equipes, colaboradores }); }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [tentativa, comColaboradores]);
  return { ...l, falhou, tentar: () => setTentativa((x) => x + 1) };
}

const SEM = "SEM";

/**
 * Para qual equipe os contratos vão, com a caixa das OS futuras já marcada. Na gaveta da equipe (os marcados) e ao inativar
 * a equipe ou o colaborador (todos os dele, e com `inativando` as visitas atrasadas também). `de`: quem atende hoje, o id da equipe ou "t:<id>" do colaborador.
 */
export function PassarContratos({ ids, de, comSemEquipe = true, onCancelar, aoPassar, rotuloCampo = "Passar para", inativando = false }: {
  ids: string[]; de: string | null; comSemEquipe?: boolean; onCancelar?: () => void; aoPassar: () => void; rotuloCampo?: string; inativando?: boolean;
}) {
  const doColaborador = !!de?.startsWith("t:");
  const { falhou, tentar, ...todos } = useDestinos(doColaborador);
  const equipes = todos.equipes.filter((e) => e.id !== de), colaboradores = todos.colaboradores.filter((t) => t.id !== de);
  const [para, setPara] = useState("");
  const [levar, setLevar] = useState(true);
  const [feitos, setFeitos] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const futuras = useFuturasDosContratos(ids, para === SEM ? "" : para, inativando);
  const enviando = feitos !== null;

  async function passar() {
    if (!para) { setErro(doColaborador ? "Escolha quem assume." : "Escolha a equipe."); return; }
    setErro(""); setFeitos(0);
    try {
      const destino = para === SEM ? null : para;
      const r = await passarContratos(ids, destino, levar && !!futuras.n, setFeitos, inativando);
      const nome = equipes.find((e) => e.id === destino)?.nome;
      toast(textoMovidos(r, nome ? rotuloEquipe(nome) : colaboradores.find((t) => t.id === destino)?.nome ?? null));
      aoPassar();
    } catch (e) { setErro(semRede(e)); } finally { setFeitos(null); }
  }

  return (
    <div className="space-y-3" data-passar-contratos>
      <FormField label={rotuloCampo} name="para">
        <Select aria-label={rotuloCampo} value={para} onChange={(e) => { setPara(e.target.value); setErro(""); }} disabled={enviando} data-equipe-destino>
          <option value="">{doColaborador ? "Selecione a equipe ou o colaborador" : "Selecione a equipe"}</option>
          {doColaborador ? (
            <>
              <optgroup label="Equipe">{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</optgroup>
              <optgroup label="Colaborador">{colaboradores.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
            </>
          ) : equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          {comSemEquipe && <option value={SEM}>Sem equipe</option>}
        </Select>
      </FormField>
      {falhou && <ErroAoCarregar compacto oque={doColaborador ? "as equipes e os colaboradores" : "as equipes"} onTentar={tentar} />}
      {futuras.erro && <ErroAoCarregar compacto oque={inativando ? "as visitas" : "as OS futuras"} motivo={futuras.erro} onTentar={futuras.recontar} />}
      <CaixaOsFuturas id="contratos-equipe" n={futuras.n} marcado={levar} onChange={setLevar}
        texto={inativando ? () => textoLevarVisitas(futuras.visitas) : textoLevarFuturas} detalhe={inativando ? DETALHE_VISITAS : DETALHE_FUTURAS} />
      <ComoFica ids={ids} de={de} para={para === SEM ? null : para || undefined} ligado={levar} />
      {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancelar && <Button type="button" variant="secondary" onClick={onCancelar} disabled={enviando}>Cancelar</Button>}
        <Button type="button" onClick={() => void passar()} disabled={enviando || !ids.length || futuras.contando || !!futuras.erro} data-confirmar-passar>
          {(enviando || futuras.contando) && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
          {enviando && ids.length > LOTE_CONTRATOS ? `${feitos} de ${ids.length}` : `Passar ${plural(ids.length, "contrato", "contratos")}`}
        </Button>
      </div>
    </div>
  );
}

/**
 * Inativar ou demitir quem atende contratos: escolhe aqui quem assume, e o Inativar libera. As visitas não iniciadas vão
 * junto, as atrasadas e a série inteira das futuras, com a quantidade de cada uma antes de passar. Sem Equipes › Gerenciar e Contratos › Editar, fica só o motivo do bloqueio.
 */
export function ContratosAntesDeInativar({ ids, de, aoPassar }: { ids?: string[]; de: string; aoPassar: () => void }) {
  const { pode } = usePermissoes();
  if (!ids?.length || !pode("equipes", "gerenciar") || !pode("contratos", "editar")) return null;
  return <PassarContratos ids={ids} de={de} aoPassar={aoPassar} inativando />;
}
