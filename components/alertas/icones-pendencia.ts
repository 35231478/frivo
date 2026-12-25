/** O ícone e a cor de cada pendência (lib/alertas/pendencias): o mesmo no painel e no sino. */
import { DatabaseBackup, Headset, CopyCheck, RefreshCwOff, FileX2, FileBadge, Gavel, BellOff, CalendarClock, PauseCircle, FileSignature, HandCoins, MessageCircle, MessageSquareReply, PackageMinus, Receipt, ShieldAlert, Timer, UserX, Wallet, type LucideIcon, Building2, FileText, ClipboardCheck, FileCheck, CalendarRange, Truck } from "lucide-react";
import type { IconePendencia, TomPendencia } from "@/lib/alertas/pendencias";

export const ICONE_PENDENCIA: Record<IconePendencia, LucideIcon> = {
  solicitacao: Headset, art: FileBadge, semTecnico: UserX, atrasada: Timer, esquecida: Timer, impedimento: PauseCircle, comentario: MessageSquareReply, pmoc: ShieldAlert,
  orcamento: CalendarClock, despesa: Receipt, pagar: Wallet, receber: HandCoins, estoque: PackageMinus, pedidoCliente: FileSignature, semNotificacao: BellOff, obra: Building2, whatsapp: MessageCircle, relatorio: FileText, documento: FileCheck, contrato: CalendarRange, veiculo: Truck, licitacao: Gavel,
  // o mesmo ícone de Conferir cadastro no menu
  equipamento: ClipboardCheck,
  // o mesmo ícone de Configurações › Retorno programado
  retorno: CalendarClock,
  // Cobrança C5: despesa possivelmente duplicada; receita de serviço sem NFS-e (o mesmo ícone das NFS-e não aceitas)
  duplicada: CopyCheck, semNfse: FileX2,
  // Rotinas: rotina automática ou aviso de fora com falha
  rotina: RefreshCwOff,
  exportacao: DatabaseBackup,
  // o mesmo ícone da Folha do mês no menu
  folha: HandCoins,
};

/** A cor do ícone pelo tom (tokens da identidade) */
export const COR_TOM: Record<TomPendencia, string> = { atrasado: "text-atrasado", atencao: "text-atencao", acento: "text-acento" };
