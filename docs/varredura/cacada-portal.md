# Caçada de defeitos: Portal do cliente (22/12/2026)

Varredura do portal do cliente: Início, Faturas, Agenda, Equipamentos, Chamados, Pedido de compra e Minha conta.
Foram testadas as permissões de cada contato (sem aprovar, só boletos, só chamados), o módulo desligado, a outra
empresa, o duplo clique, o fuso e a largura de 390. Tudo rodou na base de QA (`frivo_qa`), com dados fictícios
(contatos `portal.leitura.qa`, `portal.boletos.qa` e a fatura `QA-P1`). Os prints estão em
`docs/varredura/prints/cacada-portal/`. "Antes" é o master e "depois" é este ramo, os dois em 1440 e 390.

## Corrigidos

### P-1. Quem não pode aprovar faturas aprovava pelo "Ver a fatura"
- **Reproduzir:**
  1. Use um contato com "Ver financeiro" e "Ver valores", sem "Aprovar faturas".
  2. Vá a Faturas › "Ver a fatura".
  3. O cartão diz "Sem permissão para aprovar faturas", mas o link abre a página pública da aprovação (`/medicao/<token>`), com o quadro "Aprovar fatura", e a aprovação é gravada.
  4. Sem "Ver valores", o mesmo link mostrava os valores que o cartão esconde.
- **Correção:**
  - Quem aprova continua indo à página da aprovação.
  - Quem só vê os valores vai à versão de impressão (`/medicao/<token>/imprimir`), sem o quadro.
  - Sem "Ver valores", não há link (`linkDoCartaoDaFatura` em `lib/portal/fatura-portal.ts`).
- **Teste:** `portal-fatura-itens` › "vê valores mas não aprova…" e "sem ver valores… sem aprovar".
- **Prints:** `antes|depois-fatura-sem-aprovar-{1440,390}.png`. O antes termina em "Aprovar fatura"; o depois é a impressão, sem o quadro.
- **Fica registrado:** o token continua na URL da impressão, então quem copia o endereço e tira o `/imprimir` chega à página da aprovação. Veja D-xx (b) abaixo.

### P-2. Equipamentos desligado: o link direto ainda abria a ficha
- **Reproduzir:**
  1. Desligue o módulo Equipamentos na Loja de Módulos. O menu do portal esconde Equipamentos e a lista some.
  2. Abra `/portal/equipamentos/<id>` direto (favorito ou link antigo de e-mail).
  3. A ficha abre inteira, com "Registrar reclamação" e "Abrir chamado".
- **Correção:** a página do equipamento confere o módulo, como a lista, e mostra "Esta seção não está disponível".
- **Teste:** `portal-cliente-pro-pg` › o caso do módulo desligado.
- **Prints:** `antes|depois-equipamento-modulo-desligado-{1440,390}.png`.

### P-3. Abrir chamado: o duplo clique abria dois chamados
- **Reproduzir:**
  1. No portal, vá a Chamados › Abrir chamado e preencha.
  2. Clique duas vezes rápido em "Abrir chamado".
  3. O `disabled` do estado só vale no próximo render, então os dois cliques mandam o POST e nascem duas OS.
  4. Depois do sucesso o botão também voltava a ficar ativo enquanto a tela trocava.
- **Correção:**
  - Uma trava síncrona (`useRef`) no envio.
  - Depois do sucesso o botão fica travado; só o erro destrava.
- **Teste:** `leva2-chamado-form-ui` › "duplo clique… um POST só" e "erro destrava".
- Não tem print: o efeito é o número de chamados criados, que o teste confere.

### P-4. Início com "Fatura em aberto" para quem não abre as Faturas
- **Reproduzir:**
  1. Use um contato com "Ver boletos", sem "Ver financeiro".
  2. O Início mostra "Fatura em aberto" em "Precisa de você".
  3. O botão leva a `/portal/financeiro`, que responde "Sem permissão para ver esta seção". O menu já não tinha Faturas.
- **Correção:** o cartão do Início pede as duas permissões, as mesmas da página das Faturas.
- **Teste:** `portal-rodada3-inicio-pg` › "caçada do portal P-4…".
- **Prints:**
  - `antes-inicio-so-boletos-{1440,390}.png` e `antes-inicio-so-boletos-destino-{1440,390}.png` (o "Sem permissão").
  - `depois-inicio-so-boletos-{1440,390}.png`, sem o cartão.

### P-7. Agenda: a visita de ontem à noite aparecia em "Próximas visitas"
- **Reproduzir:**
  1. Uma OS agendada para 21/12 às 22h (Brasília) fica gravada como 22/12 01:00 UTC.
  2. Em 22/12, a Agenda comparava a data com a meia-noite UTC de hoje, então a OS aparecia em "Próximas visitas" com a data 21/12.
  3. O detalhe do mesmo chamado já dizia "a reagendar".
- **Correção:** `lib/portal/agenda-filtros.ts` separa os dois jeitos de gravar a previsão:
  - dia civil (meia-noite UTC): hoje vale até o fim do dia;
  - instante: passou se for antes da meia-noite de Brasília.
- **Teste:** `portal-agenda-filtros`, com as horas de Brasília, a noite que já é amanhã em UTC e os filtros do Prisma.
- **Prints:** `antes|depois-agenda-visita-de-ontem-{1440,390}.png`. O antes mostra a OS-1280 em "Próximas visitas (9)"; o depois a mostra em "Visitas a reagendar (1)".

### P-9. Pedido de compra aceitava orçamento com Orçamentos desligado
- **Reproduzir:**
  1. Desligue o módulo Orçamentos. A tela do pedido de compra não lista orçamento.
  2. Mande `POST /api/portal/pedidos-compra` com `orcamentoIds` de um orçamento aguardando PC.
  3. O pedido nasce ligado ao orçamento, com o evento na trilha.
- **Correção:** com o módulo desligado, `orcamentoIds` é recusado com 400 ("item inválido"), como item de outro cliente.
- **Teste:** `pedido-cliente-portal-pg` › "enviar: …", no trecho do P-9.
- Não tem print: é só da API.

### Troca de senha do portal (P-8): foi para o PR de Acesso (#1258, A-7)
Com a senha errada em pedidos paralelos, todos passavam do limite de 5 tentativas, porque a tentativa só contava
depois do bcrypt. A correção usa o `contandoEsta` que o #1258 criou para a verificação em duas etapas, por isso foi
para lá.

## Registrados (não corrigidos aqui)

- **D-xx (a), regra nova: o valor da fatura no portal é o bruto das retenções.**
  - O cartão e a lista mostram `valorLiquido`, mas o boleto sai por `valorLiquido − valorRetencoes`.
  - Um cliente com ISS retido vê R$ 1.850,00 na fatura e paga um boleto de R$ 1.757,50.
  - Recomendação, seguindo o Conta Azul, que mostra o "valor a receber" depois das retenções: no portal, mostrar "Valor a pagar" (líquido das retenções) e, abaixo, "Retenções: R$ X".
- **D-xx (b), regra nova: a página pública da fatura é um link ao portador.**
  - Mesmo com o P-1, quem tem o token (pela impressão ou por um e-mail encaminhado) chega à página da aprovação.
  - Recomendação: aprovação pelo portal numa rota autenticada, que confere "Aprovar faturas", e o link do e-mail com validade e uso único.
- **Boleto (só registrar):**
  - O boleto de uma medição manual antiga aparece em todas as contas da fatura, sempre com o valor cheio.
  - O cliente com parcelas vê o mesmo boleto repetido.
  - É emissão de boleto, então só fica registrado aqui.

## Sem defeito

- Outra empresa e outro cliente da mesma empresa: a ficha do equipamento e o chamado dão 404 ("Página não encontrada").
- Em 390 não há rolagem lateral em nenhuma tela do menu: Início, Chamados, Abrir chamado, Agenda, Equipamentos e a ficha, Documentos, Faturas, Orçamentos, Pedido de compra, Obras, Pessoas, Reclamação e Perfil. O único erro é o React #418, o ruído de hidratação já conhecido (VF-09).
