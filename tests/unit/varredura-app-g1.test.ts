// @vitest-environment happy-dom
/**
 * Varredura do app, grupo 1 (entrada, casca e o dia) — as regras puras das correções:
 *  - g1-01: a linha única dos avisos de andamento no Meu dia;
 *  - g1-03: o contador conta as "Começadas antes" (g1-04 virou proposta: a próxima não muda);
 *  - g1-24: o título da barra corta no tipo, nunca no nº da OS;
 *  - g1-25/27: os textos da trava de localização;
 *  - g1-32: os passos dos primeiros dias curtos, o porquê no (i);
 *  - g1-38: o Sair com gravações, com o plural certo;
 *  - g1-39/40: o checklist do veículo com um toast só;
 *  - g1-49/50/52/55/57/58: textos curtos e as vistas desligadas voltam ao Meu dia.
 * Dados fictícios.
 */
import { describe, expect, it, vi } from "vitest";
import { textoAvisoDoDia } from "@/lib/tecnico/andamento";
import { partesDoTitulo, tituloDaBarra } from "@/components/tecnico/barra-interna";
import { textoTravaLocalizacao } from "@/components/tecnico/localizacao-gate";
import { PORQUE_PASSO, TEXTO_PASSO } from "@/lib/tecnico/primeiros-dias";
import { textoSairComGravacoes, TITULO_SAIR_COM_GRAVACOES } from "@/components/tecnico/sair";
import { MSG_SEM_VEICULO_HOJE, ROTULO_NAO_VOU_USAR, textoChecklistEnviado } from "@/components/tecnico/porteiro";
import { TEXTO_SAIR } from "@/components/tecnico/voltar-raiz";
import { ACAO_REGISTRAR_CHEGADA, tituloChegada } from "@/lib/tecnico/chegada-gps";
import { MSG_SEM_PIX } from "@/lib/tecnico/primeiro-acesso";
import { resumoDoDia } from "@/components/tecnico/meu-dia";
import { vistaDesligada } from "@/components/tecnico/app-tecnico";
import type { CartaoTela } from "@/lib/tecnico/offline/tipos";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const cartao = (atividadeId: string, status: string, hora: string | null = null): CartaoTela => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null,
  dia: "2027-01-04", hora, duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: "Loja Centro", endereco: "Rua Exemplo, 1", rota: null,
  descricao: "", equipamentos: 0, atendidos: 0, adicionais: 0, pausa: null, local: { chave: "e:loja", nome: "Loja Centro" },
} as unknown as CartaoTela);

describe("g1-01: a linha única dos avisos de andamento", () => {
  it("um motivo só, motivos misturados e nenhum", () => {
    expect(textoAvisoDoDia(["outro-dia", "outro-dia"], 4)).toBe("2 OS em andamento de outro dia");
    expect(textoAvisoDoDia(["fim-do-dia"], 4)).toBe("Expediente encerrado: 1 OS em andamento");
    expect(textoAvisoDoDia(["limite"], 6)).toBe("1 OS em andamento há mais de 6 h");
    expect(textoAvisoDoDia(["limite", "outro-dia", "fim-do-dia"], 4)).toBe("3 OS em andamento há muito tempo");
    expect(textoAvisoDoDia([], 4)).toBeNull();
  });
});

describe("g1-03: o contador e a próxima do Meu dia", () => {
  it("as Começadas antes entram no total e nas concluídas", () => {
    const r = resumoDoDia([cartao("a1", "CONCLUIDA", "08:00"), cartao("a2", "PENDENTE", "10:00")], [], [cartao("v1", "EM_ANDAMENTO")]);
    expect([r.total, r.concluidas]).toEqual([3, 1]);
  });
  it("a próxima continua a primeira que não está concluída nem cancelada (g1-04 virou proposta: o 'Cheguei' dela fica)", () => {
    const r = resumoDoDia([cartao("a1", "CONCLUIDA", "08:00"), cartao("a2", "CANCELADA", "09:00"), cartao("a3", "PENDENTE", "10:00")], []);
    expect(r.proxima).toBe("a3");
    expect(resumoDoDia([cartao("a1", "CONCLUIDA")], []).proxima).toBeNull();
  });
});

describe("g1-24: o título da barra interna", () => {
  it("o corte cai no tipo; o nº da OS fica inteiro", () => {
    expect(partesDoTitulo(tituloDaBarra("Manutenção Preventiva", "OS-0412"))).toEqual(["Manutenção Preventiva", " · OS-0412"]);
    expect(partesDoTitulo(tituloDaBarra(null, "OS-0412"))).toEqual(["OS-0412"]);
  });
});

describe("g1-25/27: a trava de localização", () => {
  it("procurando, bloqueada e sem GPS", () => {
    expect(textoTravaLocalizacao("verificando")).toEqual({ titulo: "Procurando sua localização…", botao: "Permitir localização", texto: null });
    expect(textoTravaLocalizacao("negada")).toEqual({ titulo: "Localização bloqueada", botao: "Tentar de novo", texto: null });
    expect(textoTravaLocalizacao("sem-suporte")).toEqual({ titulo: "Localização indisponível", botao: null, texto: "Este aparelho não informa a localização. Use um celular com GPS." });
  });
});

describe("g1-32: os passos dos primeiros dias", () => {
  it("curtos; o porquê no (i)", () => {
    expect([TEXTO_PASSO.instalar, TEXTO_PASSO.ativar, TEXTO_PASSO.bloqueado]).toEqual([
      "Instale o app na tela de início.", "Ative as notificações.", "Notificações bloqueadas: libere em Ajustes › Notificações › Frivo.",
    ]);
    expect(PORQUE_PASSO.instalar).toBe("Instalado, o app abre mais rápido e funciona melhor sem sinal.");
    expect(PORQUE_PASSO.ativar).toBe("Você fica sabendo na hora de OS nova, reagendada ou de recado do escritório.");
    expect(PORQUE_PASSO.bloqueado).toBeNull();
  });
});

describe("g1-33/38/39/40/49/58: textos curtos", () => {
  it("o recado pronto do Pix sem dados", () => {
    expect(MSG_SEM_PIX).toBe("Meus dados de pagamento (Pix) não estão cadastrados.");
  });
  it("Sair com gravações no aparelho, com o plural certo (os textos do g4-32)", () => {
    expect(TITULO_SAIR_COM_GRAVACOES).toBe("Sair com gravações no aparelho?");
    expect(textoSairComGravacoes(1)).toBe("Há 1 gravação no aparelho. Ficam guardadas e sobem na próxima entrada neste celular.");
    expect(textoSairComGravacoes(4)).toBe("Há 4 gravações no aparelho. Ficam guardadas e sobem na próxima entrada neste celular.");
  });
  it("o checklist do veículo: um toast só", () => {
    expect(textoChecklistEnviado(false)).toBe("Checklist registrado.");
    expect(textoChecklistEnviado(true)).toBe("Checklist guardado. Sobe quando o sinal voltar.");
    expect(MSG_SEM_VEICULO_HOJE).toBe("Registrado: sem o veículo hoje.");
    expect(ROTULO_NAO_VOU_USAR).toBe("Não vou usar");
  });
  it("o voltar na raiz e a chegada pelo GPS", () => {
    expect(TEXTO_SAIR).toBe("Voltar de novo para sair");
    expect(tituloChegada("Loja Centro")).toBe("Chegou em Loja Centro?");
    expect(ACAO_REGISTRAR_CHEGADA).toBe("Cheguei");
  });
});

describe("g1-52/55: a vista desligada volta ao Meu dia", () => {
  it("Desempenho sem participar e O que levar desligado", () => {
    expect(vistaDesligada({ ver: "desempenho" } as any, { desempenho: false, oQueLevar: true })).toBe(true);
    expect(vistaDesligada({ ver: "desempenho" } as any, { desempenho: true, oQueLevar: true })).toBe(false);
    expect(vistaDesligada({ ver: "levar" } as any, { desempenho: true, oQueLevar: false })).toBe(true);
    expect(vistaDesligada({ ver: "levar" } as any, { desempenho: true, oQueLevar: true })).toBe(false);
    expect(vistaDesligada({ ver: "dia" } as any, { desempenho: false, oQueLevar: false })).toBe(false);
    expect(vistaDesligada(null, { oQueLevar: false })).toBe(false);
  });
});
