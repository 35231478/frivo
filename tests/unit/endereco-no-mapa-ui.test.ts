// @vitest-environment happy-dom
/** Abrir um cadastro com posição não consulta nem troca nada; mudar o endereço tira a posição antiga quando a nova não é achada */
import { afterEach, expect, it, vi } from "vitest";
import { act, createElement, useCallback, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useAutoGeocode } from "@/hooks/use-auto-geocode";
import { EnderecoAutocomplete } from "@/components/ui/endereco-autocomplete";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("abrir, mudar, não achar e escolher na lista", async () => {
  vi.useFakeTimers();
  let achados: unknown[] = [];
  const f = vi.fn(async () => new Response(JSON.stringify(achados)));
  vi.stubGlobal("fetch", f);
  let tela: any;
  const base = { logradouro: "Rua Um", numero: "1", cidade: "Anápolis", estado: "GO", lat: -16.1 as number | null, lng: -48.1 as number | null };
  function Tela() {
    const [id, setId] = useState<string | null>(null), [form, setForm] = useState({ ...base, logradouro: "", lat: null as number | null });
    const g = useAutoGeocode(form, useCallback((c) => setForm((x) => ({ ...x, lat: c?.lat ?? null, lng: c?.lng ?? null })), []), { id, temPosicao: form.lat !== null });
    tela = { setId, setForm, form, ...g };
    return null;
  }
  const passa = () => act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  await act(async () => { root = createRoot(document.createElement("div")); root.render(createElement(Tela)); });
  await act(async () => { tela.setForm(base); tela.setId("u1"); });
  await passa();
  expect([f.mock.calls.length, tela.form.lat]).toEqual([0, -16.1]);

  achados = [{ lat: "-16.6", lon: "-49.2", address: { city: "Goiânia", state: "Goiás" } }];
  await act(async () => tela.setForm((x: any) => ({ ...x, logradouro: "Rua Dois" })));
  await passa();
  expect([f.mock.calls.length, tela.form.lat, tela.problema.status]).toEqual([1, null, "OUTRA_CIDADE"]);

  achados = [{ lat: "-16.32", lon: "-48.95", address: { city: "Anápolis", state: "Goiás" } }];
  await act(async () => tela.setForm((x: any) => ({ ...x, logradouro: "Rua Três" })));
  await passa();
  expect([f.mock.calls.length, tela.form.lat, tela.problema]).toEqual([2, -16.32, null]);

  await act(async () => { tela.conhecer({ ...base, logradouro: "Rua Quatro" }); tela.setForm({ ...base, logradouro: "Rua Quatro", lat: -16.4 }); });
  await passa();
  expect([f.mock.calls.length, tela.form.lat]).toEqual([2, -16.4]);
});

it("a sugestão do endereço só abre com o campo em uso e fecha ao sair dele", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ lat: "-16.32", lon: "-48.95", display_name: "Rua Um, Anápolis", address: { road: "Rua Um" } }]))));
  const caixa = document.body.appendChild(document.createElement("div"));
  function Tela() {
    const [v, setV] = useState("");
    return createElement("div", null, createElement(EnderecoAutocomplete, { value: v, onChange: setV, onSelect: () => {} }), createElement("input", { id: "numero" }));
  }
  await act(async () => { root = createRoot(caixa); root.render(createElement(Tela)); });
  const rua = caixa.querySelector("input")!, numero = caixa.querySelector<HTMLInputElement>("#numero")!, abertas = () => caixa.querySelectorAll("button").length;
  const digita = (t: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(rua, t);
    rua.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const passa = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  await act(async () => rua.focus());
  await digita("Rua Um"); await passa();
  expect(abertas()).toBe(1);
  await act(async () => numero.focus());
  expect(abertas()).toBe(0);
  await act(async () => rua.focus());
  await digita("Rua Dois"); await act(async () => numero.focus()); await passa();
  expect(abertas()).toBe(0);
});
