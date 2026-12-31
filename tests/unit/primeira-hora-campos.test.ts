// @vitest-environment happy-dom
/** A primeira hora da empresa nova: o campo que abre com o foco, a data que "Agendar visita" já traz e a hora digitada depressa. */
import { afterEach, expect, it, vi } from "vitest";
import { campoDoFoco } from "@/components/ui/select-cadastro-rapido";
import { primeiroCampo } from "@/components/ui/tela-cheia";
import { selecionarAoFocar } from "@/components/ui/input-data-hora";
import { SERVICO } from "@/components/cadastro-rapido/definicoes";
import { proximoHorario } from "@/lib/os/ficha/editar-atividade";
import { paraLocalBR } from "@/lib/fuso";

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

it("novo serviço vindo da busca: o nome já está pronto e o foco vai para o valor; sem nome, ou editando, o nome", () => {
  expect(campoDoFoco(SERVICO.campos, { nome: "Limpeza de split", unidade: "un" })).toBe("valorPadrao");
  expect(campoDoFoco(SERVICO.campos, {})).toBe("nome");
  expect(campoDoFoco(SERVICO.campos, { nome: "Limpeza de split" }, "editar")).toBe("nome");
});

it("a tela cheia começa no campo marcado, mesmo com outro antes; sem marca, no primeiro", () => {
  document.body.innerHTML = `<div><select id="situacao"></select><div data-foco-primeiro><input id="cliente"></div></div>`;
  expect(primeiroCampo(document.body)?.id).toBe("cliente");
  document.querySelector("[data-foco-primeiro]")!.removeAttribute("data-foco-primeiro");
  expect(primeiroCampo(document.body)?.id).toBe("situacao");
});

it("Agendar visita sugere a próxima hora cheia no relógio de Brasília; no fim do dia, amanhã às 8h", () => {
  const sugere = (iso: string) => paraLocalBR(proximoHorario(new Date(iso)));
  expect(sugere("2027-01-05T13:20:00Z")).toBe("2027-01-05T11:00");
  expect(sugere("2027-01-05T08:00:00Z")).toBe("2027-01-05T08:00");
  expect(sugere("2027-01-31T20:10:00Z")).toBe("2027-02-01T08:00");
});

it("hora: quem já digitou antes da seleção automática não perde o primeiro dígito", () => {
  vi.useFakeTimers();
  const el = document.body.appendChild(document.createElement("input"));
  const select = vi.spyOn(el, "select");
  el.value = "08:00"; el.focus();
  selecionarAoFocar({ currentTarget: el } as any);
  el.value = "1";
  vi.runAllTimers();
  expect(select).not.toHaveBeenCalled();
});
