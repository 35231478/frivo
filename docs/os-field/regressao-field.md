# Regressão contra o Field

Refaz, na tela rodando, a conferência de cada linha de `diferencas-field.csv` que já foi corrigida e de cada bloco de
`igual-ao-field.md`. Serve para achar o que era igual e voltou atrás depois de um pacote de PRs.

- `regressao-robo.mjs`: abre as telas em 1440 e 390 e confere a ordem dos blocos, das abas e das colunas, os textos dos
  botões e dos menus, o que cada clique abre e o estado depois de voltar.
- `regressao-casos.mjs`: as conferências, cada uma com o número da linha que protege.
- `despacho-casos.mjs` e `despacho-base.mjs`: o que o despacho faz o dia todo, linhas G1 a G10. Cada cena confere o que
  ficou gravado na base, e não só a tela.
- `conferir-pacote.mjs`: o comando único, para rodar em todo pacote.
- `regressao-base.mjs`: completa a base local com os registros fictícios que as cenas abrem. Pode rodar de novo.
- `regressao-field.csv`: o resultado da última volta, linha a linha, com a data.

## Em todo pacote: um comando

Com o ramo do pacote já junto e o PostgreSQL local no ar:

```bash
FRIVO_BUILD_SEM_TIPOS=1 FRIVO_BUILD_SEM_CACHE=1 NODE_OPTIONS=--max-old-space-size=5500 npm run build
```

```bash
npm run regressao
```

O segundo comando cria a base fictícia, sobe o servidor sem acesso à internet, confere tudo em 1440 e 390 e apaga a base
no fim. Medido em máquina de 4 núcleos: 3 min 38 s, e 3 min 55 s na primeira vez do dia, que monta a base-modelo. A compilação fica fora dessa conta: é a mesma que o pacote já precisa.

- **Saída 0:** nada voltou atrás. O pacote pode seguir.
- **Saída 1:** há diferença. Cada uma sai com a tela, a linha, a largura, o motivo e o caminho do print.
- **Saída 2:** a conferência não rodou. A mensagem diz o que falta, como compilação antiga ou base fora do ar.

As cenas com diferença rodam uma segunda vez, sozinhas. Regressão falha nas duas. O que só falhou na primeira vez sai numa
linha à parte e não reprova: costuma ser máquina ocupada, mas, se a mesma cena se repetir em dois pacotes, vale olhar.

Para repetir só algumas cenas:

```bash
npm run regressao -- os-topo,despacho-lote
```

O endereço do PostgreSQL vem de `REGRESSAO_POSTGRES` (padrão `postgresql://frivo:frivo@localhost:5432`) e a porta, de
`REGRESSAO_PORTA` (padrão 3498). O comando recusa outro computador e banco sem "qa", "teste" ou "demo" no nome. Não rode
outra compilação ao mesmo tempo: a máquina lenta vira diferença falsa.

## Peça por peça

Serve para conferir um servidor que já está no ar.

```bash
E2E_BANCO=postgresql://usuario:senha@localhost:5432/base_local node docs/os-field/regressao-base.mjs
```

```bash
E2E_BASE_URL=http://localhost:3120 E2E_BANCO=postgresql://usuario:senha@localhost:5432/base_local E2E_SENHA=senha-da-demonstracao node docs/os-field/regressao-robo.mjs saida.json
```

```bash
node docs/os-field/regressao-robo.mjs --tabela docs/os-field/regressao-field.csv saida.json
```

Um segundo argumento depois de `saida.json` limita as cenas. A tabela aceita vários arquivos separados por vírgula.
Rode `regressao-base.mjs` antes de cada volta: as cenas do despacho gravam de verdade e contam com os registros novos.

**Quando uma linha dá diferente**, olhe a tela antes de corrigir. Regressão se conserta no ramo `-correcoes` do pacote. Se
a mudança foi decidida, a conferência é que muda, com o número do PR que mudou. As decisões do Edione que diferem do Field não entram aqui: estão em `diferencas-field.csv`.

## Volta de 24/12/2026

Ramo de teste do pacote com os consertos #2220 a #2223 e os três da tabela abaixo aplicados, em 1440 e 390. O resultado de
cada linha está em `regressao-field.csv`, com a ponta de `claude/soma-aq` (`547d95605`), publicada pelo #2235.

| Pacote | Conferências | Diferentes | O que era |
|---|---|---|---|
| AL | 449 | 5 | Ordem do Mais opções (#1981) nas duas larguras e local aberto: ajuste da cena. Linha 229 entra no AP. Linha 187: clique que não chegou a tempo, sem repetição do AM em diante |
| AM | 519 | 7 | Linha 229 entra no AP. Motivo ao remarcar em lote entra no AP (#2180) |
| AN | 519 | 7 | As mesmas do AM |
| AO | 519 | 1 | Linha 229 entra no AP |
| AP | 449 | 4 | Ordem do Mais opções nas duas larguras, local aberto e título do orçamento (linha 89): ajuste da cena |
| AQ | 519 | 0 | |

Nenhuma regressão em nenhum dos seis. AL e AP rodaram antes das cenas do despacho e dos três consertos delas, por isso 449.

### O que tinha voltado atrás

| Tela | O que estava diferente | Correção |
|---|---|---|
| OS aberta | Fechar levava sempre para a lista, e não para a tela de origem | #2220 |
| OS aberta | Vínculos, Movimentações e Despesas vazias sem a frase curta | #2220 |
| Editar atividade | Outros colaboradores sem o limite "(n/10)" | #2220 |
| Notificações | O sino não fechava com Esc | #2221 |
| Orçamentos, lista | Dois itens "Data" no menu Colunas | #2222 |
| Listas de OS e de Atividades em 390 | A setinha da seleção marcava a página inteira | #2223 |

Um PR por tela. Até eles entrarem, o robô acusa essas linhas na master.

## O dia do despacho

| Linha | O que a cena faz | O que confere na base |
|---|---|---|
| G1 | Remarca o dia e a hora pela atividade | Data nova, os outros campos iguais, um registro no histórico |
| G2 | Passa para outro colaborador | Sai um, entra o outro, no mesmo horário; o histórico diz quem saiu e quem entrou |
| G3 | Cancela com motivo, com clique duplo | Uma mudança só, com o motivo; a visita aparece como Cancelada na lista |
| G4 | Reabre com motivo | Sem motivo, nada muda; com motivo, OS e atividade voltam para Em andamento |
| G5 | Repete a OS por Clonar OS, com clique duplo | Uma OS nova, com o mesmo cliente, local e serviço; a de origem igual |
| G6 | Liga duas OS do mesmo cliente e desliga | Um vínculo, registrado nas duas; desligar não mexe nas OS |
| G7 | Arrasta na Linha do tempo, com e sem conflito | Horário e colaborador novos; no conflito, nada muda antes de confirmar |
| G8 | Inativa dois clientes em lote e usa Desfazer | Voltam os dois, e só eles |
| G9 | Remarca em lote sem permissão de cancelar | Grava as que dá, recusa a que já começou com o motivo; cancelar é recusado também no servidor |
| G10 | Duas pessoas editam a mesma atividade | Campos diferentes ficam os dois; no mesmo campo, a segunda é avisada antes de gravar |

As cenas usam um cliente próprio ("Robô Despacho") e semanas à frente, para não mexer nas contagens das outras telas.

**D-69, juntar duas OS em uma.** O Frivo não tem essa ação: tem Vínculos, que liga as duas sem fundir. Juntar pede regra
para número, fotos, assinatura, peças, cobrança e garantia da OS que some. Recomendação: não fundir. Mover as atividades
da segunda OS para a primeira e cancelar a segunda com o motivo "Juntada à OS n", sempre com o vínculo entre as duas.
Só enquanto nenhuma das duas começou nem foi faturada. Espera o Edione.

### O que o despacho achou

Os três defeitos já estavam na master, não vieram de pacote.

| Linha | O que estava diferente | Correção |
|---|---|---|
| G3 | A visita da OS cancelada seguia como Agendada na lista de Atividades | #2311 |
| G2 | O histórico não dizia de quem para quem a visita foi | #2312 |
| G5 | Clonar OS perdia o tipo quando ele estava só na OS | #2313 |

### O que segue aberto

**Dá para fazer já**

- Feito: linha 229, filtros Situação e Localização em Relatórios, Orçamentos (#2186).
- Já em PR de outras frentes: linhas 244 a 248, 250, 251, 253, 255 a 258, 262 a 266, 268 a 271, 273, 274, 277 e 279 a 284.
  Entram no robô no mesmo PR que as publica ou na volta seguinte.

**Espera o Edione**

- 196: Recorrências. Pede tabela nova.
- 229, só a parte de equipamento e tipo de equipamento. Pede coluna nova no item do orçamento.
- 93 e 115: campos personalizados do equipamento e do cliente, para depois da virada.
- 157: responsável obrigatório na nova OS. 193: nova solicitação.
- 275: arquivar OS. Pede coluna nova.

**Espera print do Field**

- 194: ações em lote das Solicitações.
- 195: Gerenciar e o painel de números das Solicitações.
- 198: Opções na barra do dia do Mapa.
- Localizações: a lista e o local aberto foram conferidos pela descrição, sem print.

As demais linhas "fica" de `diferencas-field.csv` são decisões que diferem do Field e continuam valendo.
