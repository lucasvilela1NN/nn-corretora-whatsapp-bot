# Guia de instalação — do zero ao bot no ar

Tempo estimado: 30 a 60 minutos. Não precisas de saber programar — é só
seguir os passos. Vais precisar de:

- [ ] Uma conta Google (para a chave do Gemini)
- [ ] Uma conta na Meta / Facebook (para a app de programador)
- [ ] Um número de WhatsApp Business (pode ser o número que já usas)
- [ ] Uma conta gratuita no Render (https://render.com)

---

## Passo 1 — Chave gratuita do Gemini (Google AI Studio)

1. Abre https://aistudio.google.com/app/apikey e entra com a tua conta Google.
2. Clica em **"Create API key"** (Criar chave de API).
3. Cria um projeto novo quando ele pedir (ex.: "Bot NN Corretora") e confirma.
4. Copia a chave que aparece (começa por `AIza...`).
5. Guarda essa chave — ela é a `GEMINI_API_KEY`.

> O plano gratuito do Gemini inclui um número generoso de pedidos por dia
> e chega para um chatbot pequeno. Se um dia o volume crescer muito, a
> Google mostra o consumo no mesmo painel.

## Passo 2 — Criar a app na Meta e ligar o WhatsApp

1. Abre https://developers.facebook.com e entra com a tua conta do Facebook.
2. Clica em **"My Apps" → "Create App"**.
3. Escolhe o tipo **"Other"** e depois **"Business"**. Dá um nome à app
   (ex.: "NN Corretora Bot") e cria.
4. No painel da app, procura **"WhatsApp"** em "Add products" e clica em **Set up**.
5. Vais para a página **WhatsApp → API Setup**. A Meta dá-te um **número
   de teste** e um **token temporário** (válido 24h):
   - Copia o **Phone number ID** (número comprido, ex.: 123456789012345) — é a `PHONE_NUMBER_ID`.
   - Copia o **Temporary access token** — é o `WHATSAPP_TOKEN` (só para testar; no passo 5 crias o permanente).

## Passo 3 — Testar que a API responde (opcional, 2 minutos)

Na mesma página de API Setup há um campo para enviar uma mensagem de
teste. Escreve o teu número pessoal (com código do país, ex.:
`5511999998888`), escolhe o modelo `hello_world` e envia. Se a mensagem
chegar ao teu WhatsApp, a ligação está boa.

## Passo 4 — Publicar o bot no Render (plano gratuito)

1. Cria uma conta em https://render.com (podes entrar com o GitHub ou
   com e-mail).
2. Primeiro, o código tem de estar no GitHub (o Render lê o código de lá):
   - Cria um repositório novo no GitHub (https://github.com/new), ex.:
     `nn-corretora-whatsapp-bot`.
   - Faz upload dos ficheiros desta pasta (`index.js`, `package.json`,
     `README.md`, `SETUP.md`) para o repositório. **Não subas o ficheiro
     `.env`** (ele tem as tuas chaves).
3. No Render, clica em **"New +" → "Web Service"** e escolhe o repositório.
4. Preenche assim:
   - **Name:** `nn-corretora-whatsapp-bot`
   - **Region:** a mais perto (ex.: Oregon ou Frankfurt)
   - **Branch:** `main`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free** (plano gratuito)
5. Antes de criar, vai a **"Environment"** (ou "Environment Variables")
   e adiciona as chaves, uma a uma:
   - `WHATSAPP_TOKEN` → o token da Meta
   - `PHONE_NUMBER_ID` → o ID do número
   - `VERIFY_TOKEN` → inventa uma palavra secreta (ex.: `nn-corretora-2026`)
   - `GEMINI_API_KEY` → a chave do Google AI Studio
   - `GEMINI_MODEL` → `gemini-2.5-flash`
   - (O `PORT` é definido pelo Render sozinho.)
6. Clica em **"Create Web Service"**. Espera uns minutos até o estado
   ficar **"Live"**. O Render dá-te um endereço, ex.:
   `https://nn-corretora-whatsapp-bot.onrender.com`

> Nota do plano gratuito: o Render "adormece" o serviço após algum
> tempo sem uso. A primeira mensagem pode demorar ~30 segundos a
> acordá-lo. Se isso incomodar, há serviços gratuitos de "keep alive"
> (ex.: UptimeRobot) que visitam o endereço de 5 em 5 minutos.

## Passo 5 — Token permanente do WhatsApp (para o bot não parar em 24h)

O token temporário do passo 2 expira em 24 horas. Para um token que não
expira:

1. No painel da Meta, vai a **Meta Business Suite → Definições →
   Utilizadores do sistema** (ou em developers.facebook.com → a tua app →
   **WhatsApp → API Setup → Step 2**).
2. Cria um **utilizador do sistema** com acesso à app e gera um token
   com a permissão `whatsapp_business_messaging`.
3. Copia o token novo e substitui o `WHATSAPP_TOKEN` no painel do
   Render (Environment). O Render reinicia o serviço sozinho.

## Passo 6 — Ligar o webhook na Meta

1. Com o bot já no ar no Render, abre a tua app em
   developers.facebook.com → **WhatsApp → Configuration**.
2. Em **Webhook**, clica em **Edit** e preenche:
   - **Callback URL:** `https://nn-corretora-whatsapp-bot.onrender.com/webhook`
     (o teu endereço do Render + `/webhook`)
   - **Verify token:** a palavra secreta que inventaste no passo 4
     (o mesmo valor de `VERIFY_TOKEN`).
3. Clica em **"Verify and save"**. Se der erro, confirma que o endereço
   está certo, que o serviço está "Live" e que o `VERIFY_TOKEN` é igual
   nos dois lados.
4. Ainda nessa página, em **"Webhook fields"**, clica em **Manage** e
   ativa apenas **`messages`** (é o único de que o bot precisa).

## Passo 7 — Testar com o teu número

1. Envia uma mensagem do teu telemóvel para o número do WhatsApp
   Business (o número de teste da Meta, ou o teu número quando o
   ligares).
2. O bot deve responder com a pergunta do objetivo (imóvel /
   levantamento / investimento).
3. Responde "quero comprar um apartamento", "300 mil", "7000",
   "20000", o teu nome — e vê se ele qualifica tudo e te passa o
   resumo. Se alguma resposta não for entendida, o bot volta a
   perguntar com o menu numerado.

## Passo 8 — Ligar o teu número real (quando estiver pronto)

O número de teste da Meta só fala com números que adicionares como
"destinatários de teste". Para usar o teu número de WhatsApp Business
a sério:

1. Em **WhatsApp → API Setup**, clica em **"Add phone number"** e segue
   o registo do teu número (recebes um código por SMS/ligação).
2. Atualiza o `PHONE_NUMBER_ID` no Render com o ID do número novo.
3. Atenção: um número só pode estar **ou** na app do WhatsApp Business
   no telemóvel **ou** na Cloud API. Ao registá-lo na API, ele sai da
   app do telemóvel. Para continuar a atender manualmente, usa o
   **Meta Business Suite** no computador ou a app **Meta Business Suite**.

---

## Custos (resumo)

| Serviço | Custo |
|---|---|
| WhatsApp Cloud API | Primeiras 1.000 conversas/mês grátis; depois paga-se por conversa (valor varia por país/categoria) |
| Gemini (Google AI Studio) | Plano gratuito com limite diário generoso |
| Render (plano Free) | Grátis (com a pausa por inatividade) |

## Se alguma coisa falhar

- **Webhook não verifica:** confirma o `VERIFY_TOKEN` igual nos dois
  lados e que o serviço está "Live" no Render.
- **Bot não responde:** vê os "Logs" no painel do Render — os erros
  aparecem lá. Causas comuns: token expirado (passo 5) ou
  `PHONE_NUMBER_ID` errado.
- **Respostas estranhas da IA:** o modelo pode mudar; troca o
  `GEMINI_MODEL` no Render (ex.: `gemini-2.0-flash`) e vê os limites
  gratuitos em https://ai.google.dev/gemini-api/docs/rate-limits.
- **Sem IA, o bot continua:** se a chave do Gemini falhar, o bot
  responde só com menus e palavras-chave — o lead continua a ser
  qualificado.
