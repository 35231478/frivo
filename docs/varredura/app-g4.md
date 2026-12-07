# Achados g4: Chat, Despesas, Perfil, Offline e Configurações do app

Master 213f472. Código lido em /home/user/frivo/.claude/worktrees/varredura-app. Prints em `docs/prints/varredura-app/g4/` (iPhone 390x844).
Caminhos abaixo são relativos à raiz do código.

## 1. Inventário

| Tela / estado | Como chegar | Print |
|---|---|---|
| Chat: lista de conversas (com sinal) | /tecnico?ver=chat ou barra › Chat | 01-chat.png |
| Chat: conversa aberta pela OS-DEMO-V1 (seletor já na OS) | /tecnico?ver=chat&a=demo-varr-a1 (ou Chat de dentro da OS) | 02-chat-os-v1.png |
| Chat: seletor de OS e de equipamento | toque no chip da OS no rodapé do Chat | 02-chat-os-v1.png |
| Chat: sem sinal, nada guardado no aparelho | Chat offline sem ter aberto antes | 03-chat-sem-sinal-nada-guardado.png |
| Chat: sem sinal, conversa guardada | abrir com sinal, depois offline | 04-chat-sem-sinal.png, 04-chat-sem-sinal-01-offline-guardada.png |
| Chat: sem conversas / "Nenhuma mensagem ainda" | conversa da OS sem mensagens | só no código (components/chat/conversa.tsx:316) |
| Chat: mensagem enviando (na fila) | enviar offline | só no código (components/chat/balao.tsx:23-24, 234) |
| Chat: mensagem recusada (Enviar sem OS / Trocar a OS / Descartar) | servidor recusa a OS | só no código (components/chat/balao.tsx:206-212, lib/tecnico/chat.ts:200-209) |
| Chat: sem permissão de conversas | perfil sem "conversas" | só no código (components/tecnico/chat.tsx:40) |
| Comentários da OS (folha) | OS › Comentários | 17-os-comentarios.png |
| Despesas: vazia | /tecnico?ver=despesas | 05-despesas.png |
| Despesas: lançar (modal vazio, preenchido, fim com Falta) | Despesas › Lançar despesa | 06-despesa-lancar-01-modal.png, 06-despesa-lancar-02-modal-preenchido.png, 07-despesa-lancar-fim.png |
| Despesas: lista Pendente / Recusada / Aprovada | cenário próprio demo-varr-g4- (apagado) | 08-despesas-lista.png |
| Despesas: excluir (confirmação) | toque numa Pendente › Excluir (cancelado) | 09-despesa-excluir-corrigir-01-confirmar-excluir.png |
| Despesas: corrigir | toque numa Pendente/Recusada | 09-despesa-excluir-corrigir-02-corrigir-fim.png |
| Despesas: empresa exige OS (modal "Entendi") | politicaDespesas.exigeOs = true | só no código (components/tecnico/despesas.tsx:316-327) |
| Despesas: aviso de limite | política com limite | só no código (lib/reembolso/config.ts:196-203) |
| Despesas: guardada no aparelho (offline) | lançar offline | só no código (components/tecnico/despesas.tsx:301,305) |
| Perfil (inteiro, cabe numa tela) | /tecnico?ver=perfil | 10-perfil.png, 11-perfil-rolado.png |
| Perfil › Meus dados | Perfil › Meus dados | 14-perfil-dados.png, 15-perfil-dados-topo.png |
| Perfil › Minha assinatura | Perfil › Minha assinatura | 14-perfil-assinatura.png |
| Perfil › Dados de pagamento | Perfil › Dados de pagamento | 14-perfil-pagamento.png |
| Perfil › Avisos (notificações push) | Perfil › Avisos | 14-perfil-avisos.png (demo sem VAPID: "Indisponíveis") |
| Perfil › Avisos ativos neste aparelho | precisa de VAPID | só no código (components/push/notificacoes-aparelho.tsx) |
| Perfil › Tela inicial / rota | Perfil › Tela inicial | 14-perfil-rota.png |
| Perfil › Primeiro acesso ("Faltam n") | Perfil | 10-perfil.png |
| Sincronização (com sinal, fila vazia) | Perfil › Sincronização | 12-sincronizacao.png |
| Sincronização sem sinal | idem offline | 13-sincronizacao-sem-sinal.png |
| Sincronização com gravação pendente / recusada / adiada | fila com itens | só no código (perfil.tsx:340-431, lib/tecnico/sync.ts:214-251); a fila estava vazia em todas as passadas |
| Indicador de sincronização no topo (Offline · n, sessão expirou) | topo do app | 13-sincronizacao-sem-sinal.png e código (components/tecnico/indicador-sync.tsx) |
| Página /offline (fallback do service worker) | /offline | 16-offline.png |
| Relatório ao cliente (WhatsApp, Baixar PDF) | OS concluída › Relatório | só no código (components/tecnico/relatorio-cliente.tsx) |

## 2. Achados

| ID | Tela | Critério | Gravidade | Classe | O que está errado | Onde | Correção sugerida | Print |
|---|---|---|---|---|---|---|---|---|
| g4-01 | App inteiro (permissões) | 8 | ALTA | CORRIGE | "Permissão nova só vale depois de sair e entrar". As permissões ficam em três lugares: (1) o cookie JWT (role, permissoes, tecnicoId gravados no login, auth.config.ts); (2) as props da página /tecnico, renderizadas no servidor (PermissoesProvider, usuario.podeGravar, config); (3) os retratos no IndexedDB. O servidor já recalcula o acesso a cada auth() e marca acessoMudou (lib/sessao-ativa.ts:63-72), mas só o layout do painel monta SincronizarAcesso. A página /tecnico não monta, o SessionProvider tem refetchOnWindowFocus={false}, a navegação do app é pushState (não volta ao servidor) e o service worker devolve o HTML guardado depois de 4 s. Resultado: cookie e props velhos até sair e entrar | app/tecnico/page.tsx:61-63; app/(dashboard)/layout.tsx:42 (onde já existe); components/providers/session-provider.tsx:8; components/acesso/sincronizar-acesso.tsx | Correção mínima: em app/tecnico/page.tsx, logo depois de `<AuthSessionProvider session={session}>` (linha 61), pôr `<SincronizarAcesso mudou={u.acessoMudou === true} />`, igual a app/(dashboard)/layout.tsx:42. Para valer também na sincronização: ao fim de cada sincronização bem-sucedida do motor (lib/tecnico/offline/motor.ts:638-655, ou um segundo ouvinte ao lado de motor.aoSincronizar em components/tecnico/contexto.tsx:107), chamar `/api/auth/session` e, se vier acessoMudou, `router.refresh()` | - |
| g4-02 | App inteiro (configurações) | 1 | MÉDIA | CORRIGE | Mudar uma chave do App do colaborador no escritório também só chega ao app depois de recarregar a página, porque o config vem das props do servidor (page.tsx:65) e SincronizarAcesso só faz refresh quando o acesso (RBAC) muda | app/tecnico/page.tsx:65; lib/sessao-ativa.ts:63-72 | Incluir uma "versão da configuração" (ex.: updatedAt de Configuracao) no retorno de /api/tecnico/meu-dia; quando mudar, `router.refresh()` | - |
| g4-03 | Equipamento em campo (servidor) | 1 | ALTA | CORRIGE | A config `cadastrarEquipamento` libera o cadastro em campo sem checar a permissão RBAC `equipamentos.criar`. Um perfil sem "criar equipamento" cadastra pelo app | lib/tecnico/cadastro-campo.ts:127; serie-campo.ts:31; foto-cadastro-campo.ts:34; etiqueta-campo.ts:45; unidade-externa-campo.ts:51 | Exigir `config.cadastrarEquipamento && pode(permissoes,"equipamentos","criar",role)` nos cinco pontos, igual ao que ligarExterna já faz com `editar` (unidade-externa-campo.ts:49-51) | - |
| g4-04 | Equipamento em campo (servidor) | 1 | ALTA | CORRIGE | A config `corrigirEquipamento` ("O técnico corrige dados do equipamento") grava a correção sem checar `equipamentos.editar`. ligarExterna e fotoExterna exigem as duas coisas; corrigir, não | lib/tecnico/alteracoes-campo-server.ts:58 | Exigir `pode(permissoes,"equipamentos","editar",role)`; sem a permissão, tratar como "SUGERE" (vai para conferência) | - |
| g4-05 | Configurações do app | 1 | MÉDIA | PROPOSTA | Duplicação config x RBAC: cadastrarEquipamento repete `equipamentos.criar`; corrigirEquipamento repete `equipamentos.editar`; o preset TECNICO já tem criar e editar (lib/permissoes.ts). Duas chaves para a mesma decisão | lib/tecnico/config-app.ts; lib/permissoes.ts | Remover cadastrarEquipamento e deixar só a permissão `equipamentos.criar`. Em corrigirEquipamento, manter só o modo (CONFERENCIA/SUGERE), com o "pode ou não" decidido por `equipamentos.editar` | - |
| g4-06 | Chat: seletor de OS | 10 | MÉDIA | CORRIGE | No seletor, a OS em andamento tem ponto âmbar (`bg-atencao`). Pelo padrão, em andamento é o ponto verde pulsante, e âmbar fica só para Atenção/prazo | components/chat/seletor-os.tsx:11 | Usar PontoEstado de estado-linha.tsx (verde pulsante) para EM_ANDAMENTO | 02-chat-os-v1.png |
| g4-07 | Chat: sem sinal | 10 | MÉDIA | CORRIGE | O aviso de sem sinal ("Sem sinal: conversa da última sincronização (às 17:52).") é uma faixa âmbar (`bg-atencao-claro text-atencao-texto`). Aviso neutro é cinza claro; âmbar é só Atenção/prazo | components/tecnico/chat.tsx:81 | Trocar para as classes do aviso neutro (cinza claro, text-ink-muted) | 04-chat-sem-sinal.png |
| g4-08 | Chat: sem sinal, nada guardado | 8 | MÉDIA | CORRIGE | Offline, sem a conversa guardada, o seletor mostra só o chip "Sem OS", mesmo havendo OS do dia nos retratos do IndexedDB: as opções vêm de `osDoDia` (servidor) mais as conversas guardadas. O texto "Sem sinal e a conversa ainda não foi aberta neste aparelho. As mensagens anteriores aparecem quando o sinal voltar." é longo | components/tecnico/chat.tsx:301,470; lib/tecnico/chat.ts:115 | Montar as opções também a partir das atividades do dia guardadas pelo motor (baixarLista). Texto: "Sem sinal. As mensagens aparecem quando o sinal voltar." | 03-chat-sem-sinal-nada-guardado.png |
| g4-09 | Chat: mensagem recusada | 8 | ALTA | CORRIGE | "Descartar" apaga do aparelho uma mensagem que nunca chegou ao servidor, sem confirmação e sem Desfazer (title "Apaga do aparelho: a mensagem nunca chegou ao servidor.") | components/chat/balao.tsx:206-212 | Toast com Desfazer por 5 s antes de apagar, ou confirmar com "Descartar a mensagem?" / "Descartar" / "Voltar" | - |
| g4-10 | Chat: mensagem recusada | 5 | MÉDIA | CORRIGE | Motivo prolixo e com "este técnico": "Esta OS não está atribuída a este técnico. Envie sem OS ou troque a OS." Os botões logo abaixo já dizem Enviar sem OS / Trocar a OS | lib/tecnico/chat.ts:200-209 | "Esta OS não é sua." | - |
| g4-11 | Chat: mensagem na fila | 5 | BAIXA | CORRIGE | "Enviando… (no aparelho, sobe quando houver sinal)" | components/chat/balao.tsx:23-24 | "Aguardando sinal" | - |
| g4-12 | Chat: fila (rótulo) | 10 | BAIXA | CORRIGE | rotuloMensagemDaFila monta uma corrente com " · ", que o padrão proíbe | lib/tecnico/chat.ts:218-226 | Duas linhas: título e meta, sem "·" | - |
| g4-13 | Chat: lista | 3 | MÉDIA | CORRIGE | Textos longos de Dica no topo do Chat. "Nenhuma mensagem ainda. A conversa é interna: o cliente não vê." explica dentro da área da conversa | components/tecnico/chat.tsx:170,194-197; components/chat/conversa.tsx:316 | Vazio: "Nenhuma mensagem." A frase "o cliente não vê" fica só no (i) | 01-chat.png |
| g4-14 | Chat: lista | 6 | BAIXA | CORRIGE | O avatar do membro é um `<img src={c.imagem}>` cru, sem tamanho reduzido nem cache, ao contrário de AvatarConversa. Na abertura do Chat, /api/tecnico/conversas e /api/tecnico/novidades foram chamados 2x cada | components/tecnico/chat.tsx:156 | Usar AvatarConversa; juntar as duas buscas iniciais (ou deduplicar no efeito) | 01-chat.png |
| g4-15 | OS › Comentários x Chat | 10 | MÉDIA | PROPOSTA | Duas interfaces para as mesmas mensagens (os_comentarios). Uma é a folha "Comentários" (balão diferente, ícone MessageSquare, meta "Minha mensagem · ... · 07/12/2026 às 16:27"); a outra é o Chat da OS (ícone MessageCircle) | components/tecnico/comentarios.tsx:19,40-63,138; os-moldura.tsx:118; equipamento.tsx:416 | Trocar o botão Comentários da OS e do equipamento por um atalho que abre o Chat já na OS (e no equipamento), e remover comentarios.tsx do app | 17-os-comentarios.png |
| g4-16 | Despesas: lançar | 8 | ALTA | CORRIGE | Com a política "exige OS" ligada, o botão "Lançar despesa" continua na lista e leva a um modal sem saída, só com "Entendi" | components/tecnico/despesas.tsx:169,316-327 | Com exigeOs, esconder o botão da lista e mostrar no vazio "Lance a despesa pela OS" com um link para a OS do dia (CAMINHO_DESPESA_DA_OS) | - |
| g4-17 | Despesas: lançar/corrigir | 10 | MÉDIA | CORRIGE | Despesas usa `<Modal aberto>` (diálogo centralizado). Comentários e as demais folhas do app usam `Modal folha` | components/tecnico/despesas.tsx:318,330 | `<Modal folha ...>` | 06-despesa-lancar-01-modal.png |
| g4-18 | Despesas: lançar | 4 | MÉDIA | CORRIGE | As 7 categorias ocupam uma grade de 2 colunas e empurram Valor, Dia e Foto para baixo da dobra. A grade não tem rótulo visível ("Tipo"), mas o texto de falta diz "o tipo". Os campos Valor e Dia têm alturas diferentes | components/tecnico/despesas.tsx:332-347 | Grade de 3 colunas (ou chips em linha que quebram) com rótulo "Tipo"; Valor e Dia com a mesma altura (min-h-[48px]) | 06-despesa-lancar-02-modal-preenchido.png |
| g4-19 | Despesas: lançar | 5 | BAIXA | CORRIGE | "Falta: o tipo, o valor, quem pagou e a foto do cupom." | lib/tecnico/despesas.ts:218-227; components/tecnico/despesas.tsx:375 | "Falta: tipo, valor, pagamento e foto do cupom." | 07-despesa-lancar-fim.png |
| g4-20 | Despesas: lista | 5 | BAIXA | CORRIGE | Os rótulos de pagamento são longos na linha da lista: "Do meu bolso" / "Cartão ou dinheiro da empresa" | lib/tecnico/despesas.ts:27-28 | "Do meu bolso" / "Da empresa" | 08-despesas-lista.png |
| g4-21 | Despesas: corrigir | 8 | MÉDIA | CORRIGE | Na correção, "A foto do cupom já enviada continua valendo." / "A foto do cupom continua esta." aparecem sem a foto. A rota app/api/tecnico/despesas/[id]/foto existe, mas o app nunca a usa | components/tecnico/despesas.tsx:367 | Mostrar a miniatura do cupom (GET /api/tecnico/despesas/[id]/foto) com "Trocar foto"; remover a frase | 09-despesa-excluir-corrigir-02-corrigir-fim.png |
| g4-22 | Despesas: corrigir | 8 | BAIXA | CORRIGE | "Salvar correção" fica habilitado mesmo sem nada alterado | components/tecnico/despesas.tsx:373 | Desabilitar enquanto o formulário for igual ao original | 09-despesa-excluir-corrigir-02-corrigir-fim.png |
| g4-23 | Despesas: recusada | 8 | MÉDIA | CORRIGE | Uma despesa recusada mostra só "Motivo: Almoço acima do limite sem justificativa.", sem dizer o que fazer | components/tecnico/despesas.tsx:200 | Abaixo do motivo, botões "Corrigir" e "Falar com o escritório" (abre o Chat) | 08-despesas-lista.png |
| g4-24 | Despesas: excluir | 5 | BAIXA | CORRIGE | A confirmação de exclusão é uma corrente com "·" (tipo · valor · dia) | components/tecnico/despesas.tsx:155 | "Excluir a despesa de R$ 18,00 (Estacionamento)?" | 09-despesa-excluir-corrigir-01-confirmar-excluir.png |
| g4-25 | Despesas | 3 | MÉDIA | CORRIGE | Textos explicativos no corpo: "Despesa guardada no aparelho: sobe sozinha quando houver sinal." / "Correção guardada no aparelho: sobe sozinha quando houver sinal." No limite: "... Pode lançar: o escritório confere." DICA_DESPESAS é longa | components/tecnico/despesas.tsx:33,301,305; lib/reembolso/config.ts:196-203 | Toasts "Despesa guardada." / "Correção guardada." (o indicador do topo já mostra a fila). Limite: "Acima do limite de R$ X." | - |
| g4-26 | Despesas | 6 | BAIXA | CORRIGE | A lista é buscada de novo a cada `estado.versao` do motor (GET /api/tecnico/despesas 2x na abertura) | components/tecnico/despesas.tsx:142-147 | Rebuscar só quando a fila tiver despesa sincronizada (operação do tipo despesa) | 05-despesas.png |
| g4-27 | Despesas: vazia | 5 | BAIXA | CORRIGE | "Nenhuma despesa nos últimos 90 dias" | components/tecnico/despesas.tsx:176 | "Nenhuma despesa" (os 90 dias vão para o (i)) | 05-despesas.png |
| g4-28 | Perfil | 4 | MÉDIA | CORRIGE | O cartão do perfil repete o estado de sincronização que o ícone do topo já mostra (ponto e texto) | components/tecnico/perfil.tsx:233-250 | Remover o estado do cartão; deixar só a linha "Sincronização" | 10-perfil.png |
| g4-29 | Perfil | 10 | MÉDIA | CORRIGE | Primeiro acesso usa `tom="alerta"` (vermelho) para "Faltam 5". Vermelho é falha/Parado | components/tecnico/perfil.tsx:271-273 | Tom neutro (ou âmbar, se for tratado como prazo) | 10-perfil.png |
| g4-30 | Sincronização: fila | 2 | ALTA | CORRIGE | ROTULO_OPERACAO não cobre `desfazerCadastroEquipamento`, `precisaOrcamento` e `presentes`, então o técnico vê o nome técnico cru da operação. Os rótulos usam um vocabulário fora do padrão: "Equipamento atendido/observação", "Foto do serviço", "Serviço extra", "Início do atendimento", "Visita não concluída", "QR Code lido" | components/tecnico/perfil.tsx:95-111 | Acrescentar "Cadastro desfeito", "Precisa de orçamento", "Presentes". Trocar por "Foto da atividade", "Atividade extra", "Atividade iniciada", "Atividade não concluída", "Etiqueta lida" | só no código |
| g4-31 | Sincronização: fila adiada | 2 | MÉDIA | CORRIGE | Há um segundo dicionário de rótulos (OQUE_ATRASADA) que diverge do primeiro: `tudoOk: "o “Tudo OK”"` (o padrão é "Tudo normal"), `iniciar: "o início do serviço"` | lib/tecnico/sync.ts:214-230 | Usar um só dicionário (ROTULO_OPERACAO) nos dois lugares, com "Tudo normal" e "o início da atividade" | só no código |
| g4-32 | Sincronização | 4 | MÉDIA | CORRIGE | Informação repetida e frases longas: r.detalhe mais "Última sincronização às…" e "Nada esperando para enviar."; o plural "gravação(ões)"; "O sistema não aceitou estas gravações. Continuam guardadas no aparelho."; várias frases explicativas nas linhas 409-416 | components/tecnico/perfil.tsx:353-354,395-396,409-416 | "Sincronizado às 17:52" (uma linha). Plural certo ("1 gravação" / "2 gravações"). Recusadas: "Não aceitas pelo sistema". As explicações vão para o (i) | 12-sincronizacao.png |
| g4-33 | Sincronização sem sinal | 8 | BAIXA | CORRIGE | "Sincronizar agora" fica habilitado sem sinal | components/tecnico/perfil.tsx:385 | Desabilitar com navigator.onLine false | 13-sincronizacao-sem-sinal.png |
| g4-34 | Indicador do topo / fila recusada | 2 | MÉDIA | CORRIGE | "Offline · n" usa uma palavra em inglês (o resto do app diz "Sem sinal") e uma corrente "·". Os detalhes usam travessão: "— sobe quando o sinal voltar", "Sua sessão expirou — nada foi perdido". gravacaoRecusada junta com " — ". Ainda há classes de pílula definidas | components/tecnico/indicador-sync.tsx:12-19; components/tecnico/perfil.tsx:74,76 | "Sem sinal (3)"; "Sobe quando o sinal voltar."; "Sessão expirada. Nada foi perdido."; tirar o " — " e as pílulas | 13-sincronizacao-sem-sinal.png |
| g4-35 | Minha assinatura | 8 | ALTA | CORRIGE | "Sem sinal: a assinatura fica para quando o sinal voltar." é falso: o salvar é um PUT só online, nada vai para a fila e o desenho se perde ao sair da tela (perda de dado) | components/tecnico/minha-assinatura.tsx:16,82,88 | Texto: "Sem sinal. Tente de novo quando o sinal voltar." (e manter o desenho no quadro). Ou pôr a assinatura na fila do motor | 14-perfil-assinatura.png |
| g4-36 | Minha assinatura | 5 | BAIXA | CORRIGE | "Sem conexão para mostrar agora." ("Sem conexão" num lugar e "Sem sinal" no resto) | components/tecnico/minha-assinatura.tsx:44 | "Sem sinal." | - |
| g4-37 | Dados de pagamento | 3 | MÉDIA | CORRIGE | Frase no meio da tela: "É para onde vai o reembolso das despesas. Para mudar, fale com o escritório." (e ignora comissão). No vazio: "Sem dados de pagamento cadastrados: fale com o escritório.", sem caminho para isso. Ícone Landmark decorativo | components/tecnico/dados-pagamento-app.tsx:36,51,53 | Frase para o (i). Vazio: "Nenhum dado de pagamento" com o botão "Falar com o escritório" (abre o Chat). Tirar o ícone | 14-perfil-pagamento.png |
| g4-38 | Perfil › Dados de pagamento | 1 | MÉDIA | CORRIGE | A linha "Dados de pagamento" aparece só com lancarDespesas, mas o primeiro acesso pede o PIX quando há despesa OU comissão. O técnico com comissão e sem despesas cadastra o PIX no primeiro acesso e depois não acha onde ver | components/tecnico/perfil.tsx:260; lib/tecnico/primeiro-acesso-server.ts:50 | Usar a mesma condição dos dois lados (`lancarDespesas \|\| comissao`) | 10-perfil.png |
| g4-39 | Perfil › Meus dados | 4 | MÉDIA | CORRIGE | A tela é a PerfilClient do escritório dentro do app: nome e e-mail repetidos no cabeçalho, dois avatares, "Técnico de Campo · Clima Total", cartões dentro de cartões, "Nome, contato e foto que aparecem para a equipe.", "JPG ou PNG, até 2 MB.", e um botão pequeno "Salvar alterações" à direita | components/tecnico/perfil.tsx:181-194 | Versão do app: um avatar, campos Nome/Telefone, o botão principal largo "Salvar" no rodapé; frases para o (i) | 14-perfil-dados.png, 15-perfil-dados-topo.png |
| g4-40 | Perfil › Tela inicial | 3 | BAIXA | CORRIGE | Descrições sob as opções: "As OS de hoje, na ordem do dia", "As visitas dos próximos dias" ("visitas" no lugar de atividades) | components/tecnico/perfil.tsx (Tela inicial) | Só os nomes ("Hoje", "Próximos dias"); se ficar uma descrição, "As atividades dos próximos dias" | 14-perfil-rota.png |
| g4-41 | Perfil › Avisos | 6 | MÉDIA | CORRIGE | `chaveDoServidor` busca /api/push/chave a cada chamada, sem memória: 2x em cada tela, 5x em Avisos | lib/push.ts:49-52 | Guardar a promessa num módulo (memo) e reaproveitar | 14-perfil-avisos.png |
| g4-42 | Perfil › Avisos | 2 | BAIXA | CORRIGE | A linha do Perfil diz "Avisos" e a tela diz "Notificações". A pílula "Ativas neste aparelho" e o rótulo em maiúsculas "Aparelhos que recebem" seguem o estilo antigo | components/push/notificacoes-aparelho.tsx:113,186 | Um nome só ("Avisos"); estado em texto simples "Ativos neste aparelho"; rótulo em caixa normal | 14-perfil-avisos.png |
| g4-43 | /offline | 4 | MÉDIA | CORRIGE | "Sem conexão" aparece duas vezes (rótulo em maiúsculas e h1); a frase "Os últimos dados carregados continuam disponíveis; reconecte para ver os mais recentes."; o botão "Abrir o app do técnico (funciona sem sinal)"; "Tentar novamente" (o app diz "Tentar de novo"); `rounded-lg` fora do padrão | app/offline/page.tsx | h1 "Sem sinal" só uma vez; botões "Abrir o app" e "Tentar de novo"; a frase sai | 16-offline.png |
| g4-44 | Relatório ao cliente | 9 | ALTA | CORRIGE | A mensagem fixa do WhatsApp, `Olá! Segue o relatório da visita técnica da ${r.empresa} (${r.osNumero}): ${url}`, supõe o artigo feminino "da" antes do nome da empresa e o termo "visita técnica" | lib/tecnico/relatorio-cliente.ts | "Olá! Segue o relatório da ${r.osNumero} (${r.empresa}): ${url}" ou um modelo de mensagem configurável por empresa | - |
| g4-45 | Relatório ao cliente | 10 | BAIXA | CORRIGE | O botão do WhatsApp usa `bg-success-600` (verde é cor de estado). O botão desabilitado diz "Relatório sai quando sincronizar". "Baixar PDF do relatório" abre em target=_blank (no PWA instalado, sai do app) | components/tecnico/relatorio-cliente.tsx | Botão principal padrão (primary); "Aguardando sinal"; "Baixar PDF" com download na mesma janela | - |
| g4-46 | Primeiro acesso / localização | 1 | MÉDIA | PROPOSTA | A localização é passo OBRIGATÓRIO no primeiro acesso e o texto diz "Usada para registrar a chegada no local...", mas com o padrão rastrearLocalizacao=false (e sem o módulo mapa) nada usa o GPS | lib/tecnico/primeiro-acesso.ts:42,98,118-123 | O passo localização só se aplica com rastrearLocalizacao, exigirLocalizacao ou raioChegadaM > 0 (como o pix já faz com `aplica`) | 10-perfil.png |
| g4-47 | Configurações do app | 1 | MÉDIA | PROPOSTA | Acoplamento escondido: o aviso ao cliente (avisarCliente) só aparece se exibirContatosCliente também estiver ligado | components/tecnico/aviso-cliente.tsx:133 | Juntar ou mostrar na tela do escritório que avisarCliente depende de exibirContatosCliente | - |
| g4-48 | Configurações do app | 1 | BAIXA | PROPOSTA | Chaves que ninguém precisa ver separadas: marcaDagua com três subchaves (Os, Endereco, Coordenadas); esconderValores só esconde preço de peça na ficha do equipamento; medirUso é métrica interna | lib/tecnico/config-app.ts | Ver a seção 3 | - |

## 3. Configurações do app: todas as chaves

Fonte: lib/tecnico/config-app.ts (CONFIG_APP_PADRAO), carregadas por lib/tecnico/config-app-server.ts.

| Chave | Padrão de fábrica | O que faz na tela do app | Proposta |
|---|---|---|---|
| exibirDadosCliente | true | Mostra nome e endereço do cliente na OS, no Meu dia, no Chat, no Perfil e no aceite (os-moldura.tsx:110,114,165,177; meu-dia.tsx:102,157; chat.tsx:268) | Manter |
| exibirContatosCliente | true | Mostra telefone/WhatsApp do cliente (os-moldura.tsx:111-112; meu-dia.tsx:103). Condição escondida para avisarCliente | JUNTAR com exibirDadosCliente em uma chave de 3 níveis (Nada / Nome e endereço / Tudo) |
| esconderValores | true | Esconde o valor das peças na ficha do equipamento (ficha-equipamento.tsx:179) | REMOVER: virar permissão RBAC (ex.: financeiro.visualizar), que é o lugar de "quem vê valor" |
| marcaDagua | true | Liga a marca d'água das fotos (captura.tsx:20-39) | JUNTAR as quatro em uma: marca d'água ligada/desligada com uma lista do que entra (data/hora sempre, OS, endereço, coordenadas) |
| marcaDaguaOs | true | Põe o número da OS na marca | idem |
| marcaDaguaEndereco | false | Põe o endereço | idem |
| marcaDaguaCoordenadas | false | Põe as coordenadas | idem |
| exigirLocalizacao | false | Trava o app sem a permissão de localização (app-tecnico.tsx:103-104) | Manter. O passo de localização do primeiro acesso deveria depender desta chave (g4-46) |
| fotoSomenteCamera | false | Esconde a galeria nas fotos da OS e no Chat, e o servidor recusa (fotos-os.tsx:91,113; fotos-chat.tsx:19; captura.tsx:69,74; acoes.ts:375) | Manter |
| fotosGeraisLimite | 60 | Limite de fotos gerais por OS (fotos-os.tsx:57; acoes.ts:377) | REMOVER da tela: limite técnico fixo, ninguém muda |
| conclusaoObrigatoria | false | Exige o resumo para concluir (execucao.tsx:971,1074; sync.ts:349) | MUDAR DE LUGAR para o Tipo de OS, onde estão as outras regras de Concluir (fotos mínimas, materiais, acompanhante) |
| umDispositivo | true | Encerra a sessão do outro aparelho (lib/sessao-ativa.ts; saiu-do-dia-server.ts:68-71) | Manter (segurança). Pode ir para a tela de Usuários/segurança |
| cadastrarEquipamento | true | Mostra "Cadastrar equipamento" na execução, conferência, etiqueta e unidade externa (execucao.tsx:199; conferencia-rapida.tsx:64; leitor-etiqueta.tsx:97,246; equipamento.tsx:168) | REMOVER: duplica equipamentos.criar do RBAC (g4-03, g4-05) |
| desvincularEquipamento | true | Permite tirar um equipamento da OS (rota da atividade:131; desvincular-equipamento.ts:117, regra: quem vinculou ou o líder) | JUNTAR com ordens.editar ou virar ação do RBAC (ordens.desvincularEquipamento) |
| corrigirEquipamento | "CONFERENCIA" (também SUGERE, NAO) | Correção de dados do equipamento em campo: grava e vai para conferência, só sugere, ou não deixa (alteracoes-campo-server.ts:58) | O "pode" passa para equipamentos.editar (g4-04); fica só o modo CONFERENCIA/SUGERE |
| avisarCliente | true | Botão "Avisar o cliente" no Meu dia e na execução (aviso-cliente.tsx; meu-dia.tsx:260; execucao.tsx:263) | Manter; tirar o acoplamento com exibirContatosCliente (g4-47) |
| oQueLevar | true | Cartão "O que levar" no Meu dia (o-que-levar.tsx; meu-dia.tsx:167) | Manter |
| rastrearLocalizacao | false | Rastreia o técnico no mapa a cada registro e sincronização (contexto.tsx:101,107; app-tecnico.tsx:236). Forçado a false sem o módulo mapa (page.tsx:65) | MUDAR DE LUGAR: pertence ao módulo Mapa (só faz sentido com ele) |
| raioChegadaM | 150 (0 desliga, 30-1000) | Detecta a chegada pelo GPS e sugere iniciar (chegada-gps.tsx; indicador-localizacao.tsx:67-69) | Manter; esconder com rastreio desligado |
| alertaAndamentoHoras | 4 (1-24) | Alerta de atividade em andamento esquecida (execucao.tsx:258,546) | Manter |
| lancarDespesas | true | Aba Despesas, botão na execução e linha "Dados de pagamento" no Perfil (despesas.tsx:151,236; execucao.tsx:307; perfil.tsx:260) | MUDAR DE LUGAR para Financeiro › Despesas de campo, junto com politicaDespesas |
| perguntarPresentes | true | Pergunta quem estava presente na atividade (presentes-server) | Manter |
| osSimultaneas | "MESMO_LOCAL" | Quantas atividades em andamento ao mesmo tempo (simultaneas.tsx:76; sem valor = "LIVRE") | Manter |
| pushRegras | OS_NOVA, OS_REAGENDADA, OS_CANCELADA, ATIVIDADE_ESQUECIDA e OS_COMENTARIO obrigatórios; ACEITE e DESPESA opcionais | Quais avisos o técnico pode desligar (primeiros-dias.tsx) | Manter |
| primeiroAcesso | ativo; dados, assinatura, localizacao, camera e lgpd obrigatórios; pix, notificacoes, instalar e foto recomendados | Guia do primeiro acesso (page.tsx:57; primeiro-acesso.ts) | MUDAR PADRÃO: localização obrigatória só quando alguma chave de GPS estiver ligada (g4-46) |
| situacaoEquipamento | situação OBRIGATÓRIA, fotoProblema OPCIONAL | Exige Normal/Atenção/Parado em cada equipamento (rota da atividade:176) | MUDAR DE LUGAR para o Tipo de OS (uma preventiva e um levantamento pedem coisas diferentes) |
| medirUso | true | Métricas de uso do app | REMOVER da tela: decisão interna, ninguém muda |
| politicaDespesas | vem de reembolso_config: sem limites, exigeOs false, exigeFoto true | Limite, exigir OS e exigir foto nas despesas (despesas.tsx:265) | Já fica em Financeiro › Despesas de campo; manter |
| locaisExterna | Telhado, Fachada, Sacada, Casa de máquinas, Área técnica | Opções de local da unidade externa (unidade-externa.tsx:291; cadastro-equipamento.tsx:651) | Manter |
| Conversa da OS (fora do ConfigApp, na mesma tela) | ativa, 30 dias | Liga o Chat da OS e o prazo para ver as conversas | Manter |

Chaves do Tipo de OS que o app usa (model TipoOs):

| Chave | Padrão | O que faz no app | Proposta |
|---|---|---|---|
| exigeEquipamento | true | A OS pede equipamento para concluir | Manter |
| etapasEquipamento | ANTES_DEPOIS (também ANTES_DEPOIS_ABAS, FOTOS) | Etapas de cada equipamento | Manter |
| abaMateriais | true | Mostra a aba Materiais | JUNTAR com materiaisAoConcluir (NAO_USA já esconde a aba) |
| checklistGeral | true | Mostra o checklist geral da OS | Manter |
| materiaisAoConcluir | OBRIGATORIO com a aba Materiais, NAO_USA sem ela; vazio = OPCIONAL | Pede os materiais ao concluir | Ver abaMateriais |
| pedirOrcamento | null (pergunta quando o tipo não exige equipamento) | Pergunta "Precisa de orçamento" ao concluir | JUNTAR com orcamentoPelaSituacao: as duas decidem a mesma pergunta |
| orcamentoPelaSituacao | true | Sugere orçamento quando um equipamento fica em Atenção/Parado | idem |
| acompanhanteAoConcluir | SUGERIDO | Pede o acompanhante do cliente ao concluir | Manter |
| fotosAntesMinimo / fotosDepoisMinimo | 1 / 1 | Fotos mínimas por equipamento. A ação RBAC ordens.concluirSemFotos libera | Manter |
| prazoExecucaoDias, modeloRelatorio, relatorioFotosPorEquipamento | por tipo | Prazo e relatório | Fora do app (relatório: outra sessão) |

Duplicações com o RBAC (lib/permissoes.ts):
- cadastrarEquipamento duplica equipamentos.criar, e o servidor não confere o RBAC (g4-03).
- corrigirEquipamento duplica equipamentos.editar, e o servidor não confere o RBAC (g4-04). ligarExterna e fotoExterna conferem as duas coisas (unidade-externa-campo.ts:49-51), o que deixa três regras diferentes para o mesmo equipamento.
- desvincularEquipamento é uma regra de ordens (editar) guardada como config.
- esconderValores é uma regra de "quem vê valor" guardada como config.
- conclusaoObrigatoria (por empresa) convive com fotos mínimas e ordens.concluirSemFotos (por tipo/perfil).

## 4. Fora do meu grupo

- Relatório PDF (lib/relatorio-*): o app só tem o botão; não existe rota de PDF em app/api/tecnico. O texto e o layout do PDF são de outra sessão.
- Escritório › Configurações › App do colaborador: o rótulo "O técnico corrige dados do equipamento" e a tela das chaves acima (não auditada).
- Escritório › Financeiro › Despesas de campo: os textos da política (avisoDoLimite) aparecem no app.
- Meus dados usa o PerfilClient do escritório (a tela do escritório tem os mesmos excessos).
- Demo: sem chaves VAPID, Avisos aparece como "Indisponíveis".
