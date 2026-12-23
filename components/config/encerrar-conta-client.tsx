"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, DoorClosed, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ExportacaoCompleta } from "@/components/config/exportacao-completa";
import { hrefArquivo, INTERVALO_MS } from "@/components/config/exportar-dados-client";
import { ReativarConta } from "@/components/encerramento/reativar-conta";
import { emAndamento, PARTE_COMPLETA, ROTULO_SITUACAO, type ExportacaoTela } from "@/lib/exportacao/segundo-plano-regras";
import { dataBR, nomeConfere, type LinhaPendencia } from "@/lib/encerramento/regras";
import { formatarDataHora } from "@/lib/utils";

interface Props {
  empresa: string;
  prazoDias: number;
  pendencias: LinhaPendencia[];
  confirmarCom: "senha" | "codigo";
  usuarioId: string;
  backups: ExportacaoTela[];
  andamento: { solicitadoEm: string; solicitadoPor: string; reativarAte: string } | null;
}

/** O que acontece ao confirmar, na ordem em que a pessoa sente */
const efeitos = (prazo: number) => [
  "Usuários, colaboradores no app e clientes no portal deixam de entrar.",
  "O administrador continua entrando, somente para consultar.",
  "Cobranças, lembretes, faturamento e resumos automáticos param.",
  `Em até ${prazo} dias, a conta pode ser reativada em um clique, como estava.`,
  "Depois do prazo, os dados pessoais entram na lista de exclusão.",
  "Notas e registros fiscais ficam guardados por 5 anos, contados do ano seguinte ao da nota.",
];

export function EncerrarContaClient(p: Props) {
  return (
    <div className="space-y-4">
      {p.andamento ? <EmEncerramento a={p.andamento} /> : (
        <div className="card p-4 space-y-3" data-encerrar-efeitos>
          <p className="text-sm font-semibold text-ink">O que muda</p>
          <ul className="list-disc pl-5 space-y-1 text-sm text-ink-muted">{efeitos(p.prazoDias).map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      <Backup confirmarCom={p.confirmarCom} usuarioId={p.usuarioId} inicial={p.backups} />
      <div className="card p-4 space-y-3" data-encerrar-pendencias>
        <p className="text-sm font-semibold text-ink">Em aberto</p>
        {p.pendencias.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted"><CheckCircle2 className="w-4 h-4 text-ok" aria-hidden /> Nada em aberto.</p>
        ) : (
          <ul className="divide-y divide-surface-linha">
            {p.pendencias.map((l) => (
              <li key={l.id} className="flex items-start gap-3 py-2.5" data-pendencia={l.id}>
                <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${l.impede ? "text-atrasado" : "text-atencao"}`} aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm text-ink">{l.rotulo}</p>
                  <p className="text-xs text-ink-muted">{l.detalhe}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!p.andamento && <Confirmar {...p} />}
    </div>
  );
}

function EmEncerramento({ a }: { a: NonNullable<Props["andamento"]> }) {
  return (
    <div className="card p-4 space-y-3" data-conta-encerrando>
      <div>
        <p className="text-sm font-semibold text-ink">Conta em encerramento</p>
        <p className="text-sm text-ink-muted mt-0.5">Pedido por {a.solicitadoPor} em {formatarDataHora(a.solicitadoEm)}.</p>
      </div>
      <p className="text-sm text-ink">Prazo para reativar: <strong>{dataBR(a.reativarAte)}</strong>. Até lá, a conta fica somente leitura.</p>
      <ReativarConta className="w-full sm:w-auto" />
    </div>
  );
}

/** O Backup da conta sem sair da tela: gera, acompanha e baixa o mais recente */
function Backup({ confirmarCom, usuarioId, inicial }: { confirmarCom: "senha" | "codigo"; usuarioId: string; inicial: ExportacaoTela[] }) {
  const [lista, setLista] = useState(inicial);
  const ultimo = lista[0];
  const andando = lista.some((e) => emAndamento(e.situacao));

  async function carregar() {
    const r = await fetch("/api/configuracoes/exportar-dados", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    setLista(((await r.json()).exportacoes as ExportacaoTela[]).filter((e) => e.parte === PARTE_COMPLETA));
  }
  useEffect(() => {
    if (!andando) return;
    const t = setInterval(() => void carregar(), INTERVALO_MS);
    return () => clearInterval(t);
  }, [andando]);

  return (
    <div className="space-y-2">
      <ExportacaoCompleta confirmarCom={confirmarCom} ocupado={andando} aoPedir={carregar} />
      {ultimo && (
        <div className="card px-4 py-3 flex flex-wrap items-center gap-3" data-ultimo-backup={ultimo.situacao}>
          <p className="min-w-0 flex-1 text-sm text-ink">Última geração: {formatarDataHora(ultimo.criadoEm)} <span className="text-ink-muted">· {ROTULO_SITUACAO[ultimo.situacao]}</span></p>
          {ultimo.situacao === "PRONTA" && ultimo.usuarioId === usuarioId && (
            <a href={hrefArquivo(ultimo.id)} className="btn-secondary inline-flex items-center justify-center gap-1.5 min-h-[44px]" data-baixar-backup><Download className="w-4 h-4" aria-hidden /> Baixar</a>
          )}
        </div>
      )}
    </div>
  );
}

function Confirmar({ empresa, prazoDias, pendencias, confirmarCom, backups }: Props) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario({});
  const porCodigo = confirmarCom === "codigo";
  const impedido = pendencias.find((l) => l.impede);

  function fechar() {
    if (enviando) return;
    setAberto(false); setNome(""); setConfirmacao("");
    erros.limparTudo();
  }

  async function encerrar() {
    const faltas: Record<string, string> = {};
    if (!nomeConfere(nome, empresa)) faltas.nomeEmpresa = "Digite o nome da empresa como aparece acima.";
    if (!confirmacao.trim()) faltas.confirmacao = porCodigo ? "Informe o código de verificação." : "Informe a senha.";
    if (!erros.validar(faltas)) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/configuracoes/encerrar-conta", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nomeEmpresa: nome, confirmacao }),
      });
      const d = await r.json().catch(() => ({}));
      // A página inteira recarrega: a sessão agora é somente leitura
      if (r.ok) { window.location.reload(); return; }
      setConfirmacao("");
      erros.erroDaApi(d, "Não foi possível encerrar a conta.");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    setEnviando(false);
  }

  return (
    <div className="card p-4 space-y-3" data-encerrar-acao>
      {!backups.length && <p className="text-sm text-atencao-texto" data-sem-backup>Nenhum Backup da conta gerado ainda.</p>}
      {impedido && <p className="text-sm text-atrasado-texto" data-encerrar-impedido>{impedido.rotulo}. {impedido.detalhe}</p>}
      <Button type="button" variant="danger" className="w-full sm:w-auto" disabled={!!impedido} onClick={() => setAberto(true)} data-abrir-encerrar>
        <DoorClosed className="w-4 h-4" aria-hidden /> Encerrar conta
      </Button>

      <Modal aberto={aberto} onFechar={fechar} titulo="Encerrar conta" tamanho="sm">
        <ErrosDoFormulario valor={erros}>
          <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void encerrar(); }} className="space-y-4" data-form-encerrar>
            <ResumoDeErros className="py-2.5 px-3" />
            <p className="text-sm text-atrasado-texto">Os outros acessos são bloqueados na hora. O prazo para reativar é de {prazoDias} dias.</p>
            <p className="text-sm text-ink">Empresa: <strong data-nome-esperado>{empresa}</strong></p>
            <FormField label="Nome da empresa" required name="nomeEmpresa">
              <Input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" autoFocus data-campo="nomeEmpresa" />
            </FormField>
            <FormField label={porCodigo ? "Código de verificação" : "Senha de acesso"} required name="confirmacao">
              <Input type={porCodigo ? "text" : "password"} value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete={porCodigo ? "one-time-code" : "current-password"} data-campo="confirmacao" />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={fechar}>Cancelar</Button>
              <Button type="submit" variant="danger" loading={enviando} data-confirmar-encerrar>Encerrar conta</Button>
            </div>
          </form>
        </ErrosDoFormulario>
      </Modal>
    </div>
  );
}
