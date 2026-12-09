/**
 * P-05 (varredura do app, g4-03 a g4-05) — o equipamento em campo segue a permissão do perfil. Regras puras
 * (lib/tecnico/permissao-equipamento):
 *  - a permissão efetiva: Técnico de fábrica cria e edita; Auxiliar de fábrica, nenhum; administrador, tudo;
 *  - o cadastro em campo: a empresa liga E o perfil tem "Equipamentos › Criar";
 *  - a correção: sem "Equipamentos › Editar", "com conferência" vira "só sugere"; "só sugere" e "Não" não mudam;
 *  - a configuração que a página entrega ao app leva a correção no modo efetivo, sem mexer no resto;
 *  - no aparelho: o campo ausente (página guardada de antes) não esconde nada.
 */
import { describe, expect, it } from "vitest";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import {
  cadastroEmCampo, cadastroNoAparelho, configDoPerfil, modoCorrecaoEfetivo, permissaoEquipamento, MSG_CADASTRO_SEM_PERMISSAO,
} from "@/lib/tecnico/permissao-equipamento";

const ORDENS = { dashboard: ["visualizar"], ordens: ["visualizar", "criar", "editar", "concluir"], calendario: ["visualizar"] } as const;
const perfil = (equipamentos: string[]) => montarPermissoes({ ...ORDENS, equipamentos } as any);

describe("P-05: a permissão efetiva do perfil", () => {
  it("Técnico de fábrica cria e edita; Auxiliar de fábrica, nenhum dos dois", () => {
    expect(permissaoEquipamento(PRESETS.TECNICO, "TECNICO")).toEqual({ criar: true, editar: true });
    expect(permissaoEquipamento(PRESETS.AUXILIAR, "TECNICO")).toEqual({ criar: false, editar: false });
  });

  it("perfis personalizados: cada ação por si", () => {
    expect(permissaoEquipamento(perfil(["visualizar", "editar"]), "TECNICO")).toEqual({ criar: false, editar: true });
    expect(permissaoEquipamento(perfil(["visualizar", "criar"]), "TECNICO")).toEqual({ criar: true, editar: false });
    expect(permissaoEquipamento(perfil(["visualizar"]), "TECNICO")).toEqual({ criar: false, editar: false });
  });

  it("administrador pode tudo, mesmo sem nada marcado; sem permissões, ninguém mais pode", () => {
    for (const role of ["ADMIN", "SUPER_ADMIN"]) expect(permissaoEquipamento(perfil([]), role)).toEqual({ criar: true, editar: true });
    expect(permissaoEquipamento(null, "TECNICO")).toEqual({ criar: false, editar: false });
    expect(permissaoEquipamento(undefined)).toEqual({ criar: false, editar: false });
  });

  it("a mensagem da recusa diz qual permissão falta e o que fazer", () => {
    expect(MSG_CADASTRO_SEM_PERMISSAO).toContain("Equipamentos › Criar");
    expect(MSG_CADASTRO_SEM_PERMISSAO).toContain("escritório");
  });
});

describe("P-05: o cadastro em campo", () => {
  it("a empresa liga E o perfil cria (as 4 combinações)", () => {
    expect(cadastroEmCampo({ cadastrarEquipamento: true }, true)).toBe(true);
    expect(cadastroEmCampo({ cadastrarEquipamento: true }, false)).toBe(false);
    expect(cadastroEmCampo({ cadastrarEquipamento: false }, true)).toBe(false);
    expect(cadastroEmCampo({ cadastrarEquipamento: false }, false)).toBe(false);
  });

  it("no aparelho: sem 'Criar' some; o campo ausente (página de antes) segue a empresa; empresa desligada some sempre", () => {
    const ligado = { cadastrarEquipamento: true }, desligado = { cadastrarEquipamento: false };
    expect(cadastroNoAparelho(ligado, { podeCadastrarEquipamento: false })).toBe(false);
    expect(cadastroNoAparelho(ligado, { podeCadastrarEquipamento: true })).toBe(true);
    expect(cadastroNoAparelho(ligado, {})).toBe(true);
    expect(cadastroNoAparelho(ligado, null)).toBe(true);
    expect(cadastroNoAparelho(desligado, { podeCadastrarEquipamento: true })).toBe(false);
    expect(cadastroNoAparelho(desligado, undefined)).toBe(false);
  });
});

describe("P-05: o modo da correção do cadastro", () => {
  it("sem 'Editar', 'com conferência' vira 'só sugere'; com 'Editar' fica como a empresa escolheu", () => {
    expect(modoCorrecaoEfetivo("CONFERENCIA", false)).toBe("SUGERE");
    expect(modoCorrecaoEfetivo("CONFERENCIA", true)).toBe("CONFERENCIA");
  });

  it("'só sugere' e 'Não' não mudam com a permissão (nunca libera o que a empresa desligou)", () => {
    for (const p of [true, false]) {
      expect(modoCorrecaoEfetivo("SUGERE", p)).toBe("SUGERE");
      expect(modoCorrecaoEfetivo("NAO", p)).toBe("NAO");
    }
  });

  it("a configuração da página: só a correção muda, o resto vai igual e a original não é alterada", () => {
    const config = { ...CONFIG_APP_PADRAO, corrigirEquipamento: "CONFERENCIA" as const };
    const semEditar = configDoPerfil(config, { criar: true, editar: false });
    expect(semEditar).toEqual({ ...config, corrigirEquipamento: "SUGERE" });
    expect(config.corrigirEquipamento).toBe("CONFERENCIA");
    expect(configDoPerfil(config, { criar: false, editar: true })).toEqual(config);
    // o cadastro em campo NÃO é desligado na configuração: o mesmo interruptor liga a unidade externa (segue "Editar")
    expect(configDoPerfil(config, { criar: false, editar: false }).cadastrarEquipamento).toBe(config.cadastrarEquipamento);
  });
});
