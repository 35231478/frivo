# App do técnico (/tecnico) — mapa da varredura

Varredura como técnico de verdade, na base local de QA (empresa Polar, seed de demonstração + `npm run robo:seed`),
com o servidor do robô (`next start`, rede de fora bloqueada). Nunca produção, nunca dado real.

- **Aparelhos:** Playwright WebKit (iPhone 390×844, área segura simulada) e Chromium (Android 360×800, câmera e
  microfone simulados).
- **Perfis do seed** (`tests/robo/seed-tecnico.ts`):
  - Carla: todas as permissões do app, na Equipe Robô com Paulo. Tem veículo RBO1A23 com estoque carregado,
    checklist diário, comissão, documentos, conversas e despesas.
  - Marcos: só OS › Visualizar.
- **OS de teste:** OS-1285 a OS-1298. São PMOC, preventiva, higienização, corretiva, instalação, vistoria e cadastro
  de equipamentos.
  - Quantidade de equipamentos: nenhum, 1, 20 ou 45.
  - Estados: agendada, atrasada, em andamento, pausada e concluída.
- **Dia inteiro (segunda rodada):** `ROBO_CENARIO=dia` no mesmo seed troca as OS de hoje da Carla por 6 OS ainda por
  começar, das 7h às 17h: higienização de 45 (com o Paulo), corretiva urgente, preventiva de 20 e instalação com
  material previsto (o "O que levar"), PMOC de 20 e o cadastro do bloco novo.

Resultado: **ok** = funcionou e gravou certo; **corrigido** = defeito achado e corrigido nesta varredura (com teste
que falha antes e passa depois); **pendente** = anotado, não corrigido; **decisão** = depende de regra de produto;
**fora** = fora deste trabalho (outra sessão).

## Telas e botões

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Entrada | e-mail, senha, Entrar (os dois aparelhos) | ok | |
| Entrada | sessão encerrada por outro aparelho | ok | "Sua sessão foi encerrada porque esta conta entrou em outro aparelho." |
| Checklist do veículo | OK/NOK, Enviar checklist | ok | gravou o checklist do dia |
| Checklist do veículo | Enviar com item obrigatório vazio | corrigido | o aviso ficava no topo; agora fica junto do botão |
| Checklist do veículo | fim da página no iPhone | corrigido | ficava embaixo da barra de gestos |
| Meu dia | direção A, OS do momento em destaque | ok | |
| Meu dia | Continuar, Retomar, Como chegar | ok | |
| Meu dia | "Próximo" do cartão × "Próximo equipamento" da OS | pendente | o cartão diz Sala A01 (começada, falta 3); a OS diz Sala A05 (a primeira a fazer) |
| Meu dia | OS atrasada de dias anteriores, não iniciada | decisão | não aparece no Meu dia nem nos dias da Agenda; só em "Dias anteriores" (Atrasada 3 dias) |
| Agenda | semana, próximos 14 dias, Dias anteriores, Começadas antes | ok | |
| Meu dia | OS reagendada pelo escritório: faixa "OS-1288 reagendada para 23/12 · Entendi" | corrigido | a OS sumia sem aviso: o pedido da lista do dia saía sem dizer o que o celular tinha (o Meu dia pegava carona no pedido do porteiro) |
| Meu dia | OS já começada e reagendada pelo escritório | ok | continua no dia, em "Parado" ("Em andamento desde 10:28 · Abrir") |
| Primeiro acesso | guia no Perfil (técnico só de consulta, empresa com o guia ligado): Meus dados, LGPD, assinatura | corrigido | "Está tudo certo" mostrava "Conferido", mas o servidor recusava o envio inteiro (403): a ciência da LGPD e a assinatura nunca chegavam ao escritório. Agora o que é da própria pessoa grava; gravação em OS continua recusada, item a item |
| Primeiro acesso | o guia não abre sozinho com OS em andamento | ok | de propósito: não interrompe o serviço; fica no Perfil ("Faltam 4") |
| Primeiro acesso | botão "?" de ajuda (desenho de 18 px) | ok | a área de toque já é de 44 px (borda invisível em volta) |
| Perfil (só consulta) | linha Despesas para quem só consulta OS | corrigido | decisão do Edione (22/12): o que o servidor recusa não aparece. A linha some; a lista, se aberta por outro caminho, fica só para leitura (sem Corrigir, Excluir nem Reenviar). Com o lançamento desligado pela empresa, a linha fica (N2) |
| Meu dia | nome do "+" para o leitor de tela | corrigido | dizia "lançar despesa" também para quem não tem o lançamento; agora diz só o que a gaveta oferece |
| Chat | ler, enviar texto longo | ok | chegou em os_comentarios |
| OS | A caminho (toque duplo) | ok | um registro só |
| OS | Cheguei, longe do endereço (11,9 km) | ok | pergunta e grava no histórico |
| OS | botões da pergunta "Longe do endereço" | corrigido | 42 px → 44 px |
| OS | Cheguei com 1 equipamento abre o equipamento | ok | |
| OS | pergunta "Chegou em…?" do GPS com outra OS em andamento | corrigido | cobria a OS e o chat enquanto o técnico trabalhava |
| OS | Mais ações › Pausar (motivo, observação) | ok | atividade_pausas com motivo e observação |
| OS | Retomar | ok | a pausa anterior ganhou fim |
| OS | voltar do Android com folha aberta | ok | fecha a folha e fica na OS |
| Equipamento | câmera do app, várias fotos, Pronto (N) | ok | |
| Equipamento | câmera sem sinal (sem o modo offline guardado) | corrigido | "Fotografar" não fazia nada; a foto se perdia |
| Equipamento | "Usar câmera do celular", foto de 12 MP | ok | reduzida para cerca de 240 KB |
| Equipamento | marca d'água da foto | corrigido | não saía desde a CSP de 18/12; depois saía "OS OS-1285" |
| Equipamento | Iniciar limpeza / atendimento | corrigido | dizia "limpeza" também na corretiva e na instalação |
| Equipamento | linha do equipamento | corrigido | "Split Sala B01 · Split 12.000" repetia a sala e o tipo |
| Equipamento | checklist: Atenção (foto e texto), Tudo normal, fotos pedidas | ok | |
| Equipamento | medições com vírgula (118,5) | ok | |
| Equipamento | fechar o app no meio da observação ou da medição | corrigido | o texto digitado se perdia |
| Equipamento | voltar do Android com a câmera aberta | ok | fecha a câmera e fica no equipamento |
| Equipamento | rodapé "Voltar para a atividade" (sem Concluir dentro) | ok | |
| Dois técnicos no mesmo equipamento | Carla marca Atenção; Paulo, com a tela mostrando o OK antigo, toca no OK | corrigido | o toque desmarcava e apagava a Atenção da Carla (o item ficava sem resposta); agora o desmarcar só vale se a resposta ainda for a que a tela mostrava |
| Dois técnicos no mesmo equipamento | aviso "Carla também mexeu neste equipamento" | ok | |
| Equipamento | "Tudo normal: marca OK os 1 itens…" (nome para leitor de tela) | corrigido | "marca OK o item ainda sem resposta" |
| Extras | Adicionar serviço extra (texto de 224 caracteres, equipamento, foto) | ok | servicos_adicionais com o texto inteiro e o equipamento |
| Materiais | Adicionar material (busca no catálogo, 1,5 cil, equipamento) | ok | atividade_materiais 1,5 e SAIDA de -1,5 no veículo |
| Concluir | materiais, acompanhante, Precisa de orçamento, resumo | ok | |
| Concluir | resumo ao cliente com texto longo | corrigido | cortava no meio da palavra ("próxim…") |
| Concluir | "Concluir com menos equipamentos? 44 sem registro" numa corretiva de 1 equipamento | decisão | ver abaixo |
| Concluir | "Não usei material" ao lado de "Lançar material (1)" | ok | regra: o previsto pode não ter sido usado |
| Assinatura | traçar, 5 estrelas, aceite | ok | |
| Relatório do cliente | resumo, equipamentos, Atenção, fotos antes/depois, aceite | ok | |
| Relatório do cliente | prévia do link (WhatsApp) | ok | título e site com o nome da empresa, sem a marca Frivo |
| Concluída | "Concluída às 09:10", Reabrir, Próxima parada | ok | |
| Sem sinal | Cheguei e fotos ficam no aparelho; o sinal volta e sobe | ok | "Sem sinal (1)" → "Sincronizado" |
| Sessão vencida | gravação no aparelho, entrar de novo | ok | "Entre de novo. Sessão expirada. Nada foi perdido."; a foto subiu depois de entrar |
| Acesso só de consulta (Marcos) | abrir a OS | corrigido | ficava "Não enviado (1)" para sempre; oferecia Cheguei e execução |
| Acesso só de consulta (Marcos) | rodapé da OS | corrigido | diz "Somente consulta…" e a permissão que falta |
| Acesso só de consulta (Marcos) | Mais ações › Pausar; Retomar e Encerrar sem concluir na OS pausada por outro | corrigido | o servidor recusava (403) e ficava "1 Recusado" para sempre |
| Acesso só de consulta (Marcos) | botão "+" | pendente | o nome para leitor de tela diz "Escanear etiqueta ou lançar despesa", mas a folha não tem despesa (só Escanear e Comissões) |
| OS de cadastro (0 equipamentos) | Adicionar equipamento › Escanear, Escolher do local (45), Cadastrar novo | ok | |
| Cadastrar equipamento | tipo, marca, capacidade, sala (sugestões), setor, foto | ok | gravou em equipamentos com a foto e já vinculado à OS |
| Cadastrar equipamento | Unidade externa (marca, série, local Telhado) | ok | externa_marca, externa_numero_serie e externa_local gravados |
| Cadastrar equipamento | depois de cadastrar: Abrir o equipamento, Cadastrar outro igual | ok | |
| Perfil | Comissões, Despesas, Dados de pagamento, Meus dados, Assinatura, Avisos, App de rota, Localização, Sincronização | ok | |
| Perfil | Contagem de estoque | fora | abre a tela do escritório (/estoque/contagens), fora do app, com o "Voltar" de 20 px de altura |
| Despesas | Lançar (Pedágio, meu dinheiro, foto do cupom pela câmera) | ok | despesas_campo PENDENTE com posição |
| Desempenho | escore, faixas, bônus | ok | |
| Escanear etiqueta | "Tirar foto do QR" (QR de um equipamento da OS) | ok | abriu direto a Sala A06 da OS em andamento |
| Escanear etiqueta | código digitado inexistente (QR-9999) | pendente (fluxo) | a tela "QR Code não reconhecido." só tem "← Meu dia"; falta "Ler de novo" |
| Escanear etiqueta | código digitado em minúsculas (qr-2153) | pendente | não reconhece; o campo já pede maiúsculas no teclado do celular |
| Tela pequena (320×568) | Meu dia, OS, sem rolagem para o lado | ok | nada passa da largura |
| Tela pequena (320×568) | botão "+" do Meu dia | pendente (visual) | cobre o canto do "Como chegar" do cartão em destaque; o toque no meio do botão funciona |
| Tela pequena (320×568) | título da barra da OS | pendente (visual) | com os 5 ícones com nome, o título vira "O…" |
| Celular no tema escuro | Meu dia, OS, campos | ok | o app não tem tema escuro e continua claro e legível (campos brancos com texto escuro) |

## Defeitos do teste de campo de 19/12, conferidos na master

| Defeito | Resultado |
| --- | --- |
| Concluir dentro do equipamento | ok: dentro do equipamento o rodapé é "Próximo" ou "Voltar para a atividade" |
| WhatsApp | ok: o link sai sem telefone (wa.me/?text=…) |
| Câmera de uma foto só | ok: a câmera do app junta várias fotos (Pronto (N)) |
| Resumo técnico demais | ok: texto ao cliente, sem tipo, BTU nem marca |
| Prévia do link com a marca Frivo | ok: título e site com o nome da empresa, sem ícone da Frivo |
| Horário repetido | ok: "Concluída às 09:10" uma vez |
| Cadastrar equipamento escondido | ok: "Adicionar equipamento" na OS sem equipamento e na lista, com "Cadastrar equipamento novo" |
| Sugestões de sala por cima do botão | ok: as sugestões ficam embaixo do campo, como botões, sem cobrir o "Cadastrar e vincular" |
| Barra inferior cortada | ok no iPhone 390×844: a barra fica acima da barra de gestos; o fim da tela sem a barra foi corrigido (checklist do veículo) |
| Resumo do relatório desatualizado | a conferir (reabrir e concluir de novo) |
| Lista cortada depois de concluir | a conferir |

## Conferência no escritório (OS-1285, como administradora)

| O que o técnico gravou | Onde aparece | Resultado |
| --- | --- | --- |
| Material 1,5 cil de R-32 do veículo | Movimentações: "Usado na OS · RBO1A23 · Carla · −1,5 cil" | ok |
| Serviço extra com foto | "Decidir 1 adicional" no alto da OS e na atividade (Sala A03) | ok |
| Andamento | "Em execução há 3h37 · Carla", "0 de 45 feitos" | ok |
| Material na aba Produtos | "Nenhum produto adicionado. As peças e os produtos usados nesta OS aparecem aqui." | fora (tela do escritório): o texto promete o material usado, que fica em Movimentações |

## Decisões registradas

- **Equipamentos do local "sem registro" ao concluir:** uma corretiva de 1 equipamento num colégio de 45 pergunta
  "Concluir com menos equipamentos? 44 equipamentos deste local estão sem registro". A regra veio do caso OS-4479:
  preventiva com 2 de 8 aparelhos feitos.
  - O tipo de OS não diz se a visita é do local inteiro.
  - Proposta: uma opção no tipo de OS, "Conferir os demais equipamentos do local ao concluir", ligada nos tipos de
    local inteiro (preventiva, PMOC, higienização).
  - Fica como está até a decisão.
- **OS atrasada de dias anteriores:** não iniciada, só aparece em "Dias anteriores".
  - Proposta mais simples para o técnico: mostrar no Meu dia, junto das "Começadas antes", com "Atrasada N dias".
  - Fica como está até a decisão, porque muda o que o aparelho baixa para o dia.
- **Materiais da demonstração:** os tipos sem "materiais ao concluir" gravado valem como Opcional (regra de
  propósito). A regra "material obrigatório antes de concluir" depende do SQL de preenchimento dos tipos. Conferir em
  produção.

## Anotado fora deste trabalho

- `fetch(dataUrl)` que a CSP (connect-src sem data:) também bloqueia:
  - `components/financeiro/lancamento/ler-documento.tsx`;
  - `components/financeiro/conta-receber-acoes.tsx`.
  - São telas do escritório.
- Estoque por veículo:
  - o capacitor saiu do veículo que não o tinha, e o saldo do veículo pode ficar negativo sem aviso;
  - o seed de demonstração tem uma SAIDA com quantidade positiva.
- Servidor local (`next start`): o service worker não instala.
  - A lista do modo offline tem 1440 arquivos.
  - Os de rota com `[id]` e `(.)` vêm codificados (`%5B`) e dão 404 no `next start`.
  - Na Vercel não dá para conferir daqui.

## Ainda não testado

Etiqueta por foto (OCR), "O que levar" (o seed não tem material previsto), a conferência no relatório do cliente depois de concluir.
