# Caçada de defeitos: Configurações (categorias, Faturar o mês, reembolso, portal)

Rodada de 22/12/2026, da função permanente "caçador de defeitos do financeiro, portal e configurações". Os testes rodaram na base de QA, com dados fictícios. Os prints de antes e depois, em 1440 e 390, estão em `docs/varredura/prints/cacada-configuracoes/`.

Os prints "antes" são do código do master. Os "depois" são deste PR. Todos foram tirados na mesma base de QA, com o mesmo usuário (admin).

## Corrigidos neste PR

### C-1: Excluir apagava de vez a categoria que só estava num contrato, numa recorrência a receber, numa categoria padrão ou numa regra da conciliação (alto)

**Onde:**
- `lib/financeiro/plano-categorias-server.ts` › `usoDasCategorias`;
- `lib/financeiro/plano-categorias.ts` › `UsoCategoria`.

**Como reproduzir (antes):**
1. Em Configurações › Categorias financeiras, crie a categoria de receita "Mensalidade PMOC".
2. Use a categoria só num contrato (Contratos › Editar › Categoria).
3. Volte às categorias. A linha mostra a lixeira (Excluir), como se a categoria nunca tivesse sido usada.
4. Exclua. A categoria sai de vez:
   - o contrato fica sem categoria, sem aviso (`SET NULL`);
   - as próximas contas do contrato saem sem categoria e caem em "Sem categoria" na DRE.

O mesmo vale para:
- a recorrência a receber;
- a regra da conciliação, que fica sem categoria;
- a categoria padrão, que a categoria apagada levava junto (`CASCADE`).

**Correção:**
- O uso da categoria passa a contar contratos, recorrências a receber, categorias padrão e regras da conciliação.
- A categoria em uso mostra Inativar no lugar de Excluir. O DELETE a inativa, e os vínculos continuam.
- O script `scripts/financeiro/categorias-uso.ts` conta os mesmos vínculos.

**Teste:** `tests/unit/plano-categorias-pg.test.ts`, no caso "excluir: categoria só no contrato, na categoria padrão, na recorrência a receber ou numa regra da conciliação fica (inativa)".

**Prints:** `antes|depois-categorias-grupos-{1440,390}.png`. Em "Mensalidade PMOC", o antes mostra a lixeira e o depois mostra o botão Inativar.

### C-2: Faturar o mês automático ficava parado em nome de quem saiu da empresa, e a tela dizia que estava tudo certo (alto)

**Onde:**
- `lib/faturamento/faturar-mes-auto-server.ts` › `responsavelValido`;
- `app/api/configuracoes/faturar-mes/route.ts`;
- `components/config/telas/faturar-mes.tsx`;
- `components/config/faturar-mes-config-client.tsx`.

**Como reproduzir (antes):**
1. A Ana liga "Gerar as faturas sozinho". As faturas saem em nome dela.
2. A Ana é inativada, ou perde Financeiro › Medições.
3. No dia, a rotina não gera nada. O sino mostra o erro "não está mais ativo".
4. Outro admin abre Configurações › Faturar o mês. A tela diz "As faturas saem em nome de Ana Ribeiro.", e Salvar não muda nada: a regra era "continua em nome de quem ligou". Ninguém consegue destravar a geração sem desligar e ligar de novo.

**Correção:**
- Se quem ligou não pode mais responder pela geração (inativo, ou sem Financeiro › Medições), a tela avisa em vermelho.
- Salvar passa a geração para quem salvou.
- Com o responsável válido, a regra de antes continua: outro usuário salvar não muda quem responde.

**Testes:**
- `tests/unit/faturar-mes-pr4-pg.test.ts`, no caso "C-2: com quem ligou inativo, o Salvar de outro usuário passa a geração para ele e a rodada seguinte sai";
- `tests/unit/faturar-mes-pr4.test.ts`, no caso "C-2: quem ligou não pode mais…", que cobre o aviso e o texto depois de salvar.

**Prints:** `antes|depois-faturar-mes-responsavel-inativo-{1440,390}.png`.

### C-4: Enter repetido, ou o mesmo nome de novo, criava categorias iguais (médio)

**Onde:**
- `lib/financeiro/plano-categorias-server.ts` › `criarCategoria` e `conferirNomeRepetido`;
- `components/financeiro/plano-categorias.tsx` › `FormCategoria.salvar`.

**Como reproduzir (antes):**
1. Configurações › Categorias financeiras › [+] no grupo 9.91.
2. Digite "mensalidade pmoc" e aperte Enter três vezes seguidas.
3. Nascem três categorias "mensalidade pmoc", além da "Mensalidade PMOC" que já existia. Na base de QA, foram 4 linhas com o mesmo nome.

**Correção:**
- A tela não envia de novo enquanto grava.
- O servidor recusa o nome repetido no mesmo tipo e grupo, sem diferença de maiúsculas, com 409 e a mensagem `Já existe uma categoria "X" aqui`. Se a categoria repetida estiver inativa, a mensagem pede para reativar.
- Uma trava (`pg_advisory_xact_lock`) por empresa cobre dois envios ao mesmo tempo.

**Testes:**
- `tests/unit/plano-categorias-pg.test.ts`, no caso "cadastrar: Enter repetido (5 envios ao mesmo tempo) grava UMA categoria…";
- `tests/unit/plano-categorias-cacada-ui.test.ts`, onde três envios geram um POST só.

**Prints:** `antes|depois-categoria-repetida-{1440,390}.png`.
- Antes: a gaveta fecha e as cópias entram na lista.
- Depois: o aviso "Já existe uma categoria…" aparece, e a base continua com uma linha.

### C-5: Despesas e reembolso dizia "Confira os campos marcados" sem marcar campo nenhum (médio)

**Onde:** `components/config/despesas-reembolso-client.tsx`.

**Como reproduzir (antes):**
1. Abra Configurações › Despesas de campo e reembolso.
2. Em "Dia útil do mês", ponha 25 (o máximo é 20) e clique em Salvar.
3. Nada é marcado e nada é gravado. Só os limites por categoria mostravam o erro.

Acontecia o mesmo com:
- o Dia (dia fixo);
- "A cada (dias)";
- a data-base;
- "Fechamento antes da data";
- "Avisar lançada depois de".

**Correção:** cada um desses campos mostra o próprio erro embaixo, com `aria-invalid`.

**Teste:** `tests/unit/reembolso-escritorio-ui.test.ts`, no caso "C-5: dia 25 fixo trocado para 'dia útil'…".

**Prints:** `antes|depois-reembolso-erro-dia-{1440,390}.png`. O depois mostra "Dia útil: de 1 a 20." embaixo do Dia.

### C-6: Centro de custo do reembolso inativado continuava valendo, e a tela mostrava "Nenhum" (médio)

**Onde:**
- `components/config/telas/despesas-reembolso.tsx`;
- `lib/reembolso/config.ts` › `comCentroConfigurado`.

**Como reproduzir (antes):**
1. Escolha o centro "Obras antigas" no reembolso e salve.
2. Inative o centro de custo.
3. Abra Despesas de campo e reembolso de novo. O seletor diz "Nenhum", porque a lista só trazia centros ativos.
4. Os reembolsos continuam saindo com "Obras antigas" (`lib/reembolso/servidor.ts`), e quem olha a tela acha que não há centro nenhum.

**Correção:** o centro configurado e inativado aparece no seletor como "Obras antigas (inativo)". A pessoa vê o que vale e pode trocar.

**Teste:** `tests/unit/reembolso-regras.test.ts`, no caso "comCentroConfigurado".

**Prints:** `antes|depois-reembolso-centro-inativo-{1440,390}.png`.

### C-7: Grupo só com categorias inativas mostrava Excluir, que dava erro (leve)

**Onde:** `components/financeiro/plano-categorias.tsx` › `totalNoGrupo`.

**Como reproduzir (antes):**
1. Um grupo tem uma única categoria, e ela está inativa.
2. Na aba Ativas, o grupo aparece com (0) e a lixeira.
3. Excluir dá 409 ("tem categoria dentro").

**Correção:** o botão só aparece quando o grupo não tem categoria nenhuma, ativa ou inativa. Antes, o botão olhava só as categorias da aba ou da busca.

**Teste:** `tests/unit/plano-categorias-cacada-ui.test.ts`.

**Prints:** `antes|depois-categorias-grupos-{1440,390}.png`. O grupo 9.92 está no mesmo print do C-1.

### C-8: Logo do portal sem limite de tamanho nem de tipo (médio)

**Onde:**
- `app/api/configuracoes/route.ts`;
- `lib/portal/logo.ts`;
- `components/config/portal-config-client.tsx`.

**Como reproduzir (antes):**
1. Em Configurações › Portal do cliente › Enviar logo, escolha uma imagem de 1,5 MB, ou de 20 MB. A tela aceita e grava.
2. O portal manda esse logo dentro de toda página do cliente.

A rota aceitava qualquer texto, por exemplo:
- um link externo, que vira um pixel de rastreio no portal;
- um HTML disfarçado de imagem.

**Correção:**
- A tela confere o tipo e o tamanho antes de ler o arquivo.
- O servidor confere de novo pelos bytes, como o logo da empresa: só PNG, JPEG, WEBP ou GIF, até 1 MB, e grava com o tipo real.
- O logo que já está gravado volta igual e passa, então ninguém fica sem conseguir salvar a tela.
- O botão de tirar o logo ganhou nome (`aria-label`).

**Teste:** `tests/unit/portal-logo-pg.test.ts`. Cobre a imagem válida, o link, o HTML disfarçado, a imagem grande, o logo antigo e a retirada do logo.

**Prints:** `antes|depois-portal-logo-grande-{1440,390}.png`.
- Antes: a prévia aparece e o logo pode ser salvo.
- Depois: "Logo muito grande. Tamanho máximo: 1 MB."

## Registrado, fora deste PR

- **C-3, alto, vai para o PR de Acesso (#1258).** Perfis: duplicar um perfil Contador cria um perfil comum com as permissões do Contador. Trocar o tipo de um perfil para Contador, ou de Contador para outro, não confere as vagas de Contador. O código fica em `lib/cadastros/especificos.ts`, que também está nos PRs abertos #1273, #1242 e #1239.
- **Leve, Extrato.** "Editar" numa despesa já paga abre a gaveta vazia. Fica para o PR do Extrato, na próxima volta do financeiro.

## Testes

- `tsc` sem erros.
- Testes dos módulos tocados: 36 arquivos e 321 testes, com categoria, reembolso, faturar-mes, portal e configurações no nome.
- Quatro arquivos de banco falharam só no lote, pela carga do `db push` em paralelo. Rodando um por vez, passam.
