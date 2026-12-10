/**
 * Chatbot de WhatsApp — NN Corretora (consórcio)
 * =================================================
 * API oficial do WhatsApp Business (Cloud API) + Google Gemini (plano gratuito).
 *
 * Fluxo de qualificação do lead:
 *   1. Saudação + objetivo (aquisição de imóvel / levantamento de capital / investimento)
 *   2. Faixa de crédito desejada
 *   3. Renda mensal
 *   4. Valor de aporte / entrada
 *   5. Nome do lead
 *   6. Resumo + aviso de que o consultor Lucas entrará em contacto pessoalmente
 *
 * A IA (Gemini) interpreta as respostas em texto livre. Se a chamada à IA
 * falhar (sem chave, sem internet, limite atingido...), o bot usa regras
 * simples de palavras-chave e menus numerados — continua a funcionar.
 *
 * Variáveis de ambiente (ver .env.example):
 *   WHATSAPP_TOKEN   - token de acesso da Cloud API (Meta)
 *   PHONE_NUMBER_ID  - ID do número de telefone no WhatsApp Business
 *   VERIFY_TOKEN     - palavra secreta que inventas para validar o webhook
 *   GEMINI_API_KEY   - chave gratuita do Google AI Studio
 *   PORT             - porta do servidor (o Render define sozinho)
 */

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------
require('dotenv').config();
const express = require('express');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || '';
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'nn-corretora-webhook';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
// Modelo do plano gratuito. Se a Google o descontinuar, trocar aqui
// (ex.: "gemini-2.0-flash" ou outro modelo "flash" da lista gratuita).
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
  console.warn('[AVISO] WHATSAPP_TOKEN ou PHONE_NUMBER_ID em falta — o bot arranca, mas não consegue enviar mensagens.');
}
if (!GEMINI_API_KEY) {
  console.warn('[AVISO] GEMINI_API_KEY em falta — o bot funciona só com menus/palavras-chave (sem IA).');
}

// ---------------------------------------------------------------------------
// Estado da conversa (em memória — suficiente para começar; reinicia com o servidor)
// ---------------------------------------------------------------------------
/**
 * sessions: Map<telefoneDoLead, {
 *   etapa: 'objetivo' | 'credito' | 'renda' | 'aporte' | 'nome' | 'fim',
 *   dados: { objetivo?, credito?, renda?, aporte?, nome? }
 * }>
 */
const sessions = new Map();

// ---------------------------------------------------------------------------
// Enviar mensagem pelo WhatsApp (Cloud API oficial)
// ---------------------------------------------------------------------------
async function enviarMensagem(para, texto) {
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: para,
      type: 'text',
      text: { body: texto, preview_url: false },
    }),
  });

  if (!res.ok) {
    const erro = await res.text();
    console.error(`[WhatsApp] Falha ao enviar para ${para}: HTTP ${res.status} — ${erro}`);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Gemini (Google AI Studio — plano gratuito) via REST
// ---------------------------------------------------------------------------
async function perguntarGemini(systemPrompt, mensagemUtilizador) {
  if (!GEMINI_API_KEY) return null;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: mensagemUtilizador }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
      }),
    });
    if (!res.ok) {
      console.error(`[Gemini] HTTP ${res.status} — ${(await res.text()).slice(0, 300)}`);
      return null;
    }
    const data = await res.json();
    const texto = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    return texto || null;
  } catch (err) {
    console.error('[Gemini] Erro de rede:', err.message);
    return null;
  }
}

/** Extrai um valor de uma lista fechada de opções a partir de texto livre. */
async function classificarComIA(pergunta, opcoes, textoUtilizador) {
  const systemPrompt =
    'És um classificador. Responde SEMPRE só com JSON válido, sem texto extra. ' +
    `Pergunta: ${pergunta} Opções possíveis: ${JSON.stringify(opcoes)}. ` +
    'Devolve {"valor": "<uma das opções, exatamente como escrita>", "confianca": 0-100}. ' +
    'Se a resposta do utilizador não corresponder a nenhuma opção, devolve {"valor": null, "confianca": 0}.';
  const resposta = await perguntarGemini(systemPrompt, textoUtilizador);
  if (!resposta) return null;
  try {
    const limpo = resposta.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(limpo);
    if (parsed && typeof parsed.valor === 'string' && opcoes.includes(parsed.valor)) {
      return parsed.valor;
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Regras de recurso (funcionam sem IA): palavras-chave e números do menu
// ---------------------------------------------------------------------------
function contem(texto, ...palavras) {
  return palavras.some((p) => texto.includes(p));
}

/**
 * Extrai um valor em reais de texto livre ("20000", "20 mil", "R$ 20.000",
 * "7.000") para mapear a faixa correta quando o utilizador escreve um
 * número em vez de escolher o menu. Devolve null se não houver número.
 */
function valorNumerico(texto) {
  const t = texto.toLowerCase();
  const m = t.match(/(\d[\d.,]*)/);
  if (!m) return null;
  let n = parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
  if (Number.isNaN(n)) return null;
  if (/\bmil\b/.test(t) && n < 1000) n *= 1000;
  if (/\bmilh/.test(t) && n < 1000) n *= 1000000;
  return n;
}

function classificarSemIA(etapa, texto) {
  const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  switch (etapa) {
    case 'objetivo':
      if (t === '1' || contem(t, 'imovel', 'casa', 'apartamento', 'terreno', 'comprar')) return 'Aquisição de imóvel';
      if (t === '2' || contem(t, 'capital', 'levantamento', 'dinheiro', 'emprestimo', 'credito pessoal')) return 'Levantamento de capital';
      if (t === '3' || contem(t, 'investimento', 'investir', 'renda extra', 'aplicar')) return 'Investimento';
      return null;
    case 'credito':
      if (t === '1' || contem(t, '120')) return 'Até R$ 120 mil';
      if (t === '2' || contem(t, '300')) return 'R$ 120 a R$ 300 mil';
      if (t === '3' || contem(t, '500')) return 'R$ 300 a R$ 500 mil';
      if (t === '4' || contem(t, '900')) return 'R$ 500 a R$ 900 mil';
      if (t === '5' || contem(t, 'acima', 'mais de', 'milhao', '1 milhao')) return 'Acima de R$ 900 mil';
      break;
    case 'renda':
      if (t === '1' || contem(t, '3.500', '3500', '3,5')) return 'Até R$ 3.500';
      if (t === '2' || contem(t, '7.000', '7000')) return 'R$ 3.500 a R$ 7.000';
      if (t === '3' || contem(t, '10.500', '10500')) return 'R$ 7.000 a R$ 10.500';
      if (t === '4' || contem(t, '14.000', '14000')) return 'R$ 10.500 a R$ 14.000';
      if (t === '5' || contem(t, 'acima', 'mais de')) return 'Acima de R$ 14.000';
      break;
    case 'aporte':
      if (t === '1' || contem(t, '15.000', '15000', '15 mil')) return 'Até R$ 15.000';
      if (t === '2' || contem(t, '50.000', '50000')) return 'R$ 15.000 a R$ 50.000';
      if (t === '3' || contem(t, '90.000', '90000')) return 'R$ 50.000 a R$ 90.000';
      if (t === '4' || contem(t, '125.000', '125000')) return 'R$ 90.000 a R$ 125.000';
      if (t === '5' || contem(t, 'acima', 'mais de')) return 'Acima de R$ 125.000';
      break;
    default:
      return null;
  }

  // Recurso numérico: o utilizador escreveu um valor ("20000", "20 mil", ...)
  const valor = valorNumerico(t);
  if (valor === null) return null;
  if (etapa === 'credito') {
    if (valor <= 120000) return 'Até R$ 120 mil';
    if (valor <= 300000) return 'R$ 120 a R$ 300 mil';
    if (valor <= 500000) return 'R$ 300 a R$ 500 mil';
    if (valor <= 900000) return 'R$ 500 a R$ 900 mil';
    return 'Acima de R$ 900 mil';
  }
  if (etapa === 'renda') {
    if (valor <= 3500) return 'Até R$ 3.500';
    if (valor <= 7000) return 'R$ 3.500 a R$ 7.000';
    if (valor <= 10500) return 'R$ 7.000 a R$ 10.500';
    if (valor <= 14000) return 'R$ 10.500 a R$ 14.000';
    return 'Acima de R$ 14.000';
  }
  if (etapa === 'aporte') {
    if (valor <= 15000) return 'Até R$ 15.000';
    if (valor <= 50000) return 'R$ 15.000 a R$ 50.000';
    if (valor <= 90000) return 'R$ 50.000 a R$ 90.000';
    if (valor <= 125000) return 'R$ 90.000 a R$ 125.000';
    return 'Acima de R$ 125.000';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Textos do fluxo
// ---------------------------------------------------------------------------
const PERGUNTAS = {
  objetivo:
    'Olá! Tudo bem? 😊 Aqui é da NN Corretora. Vi que fizeste uma simulação sobre cartas de crédito no nosso Instagram.\n\nMe diz: o que procuras?\n1️⃣ Aquisição de imóvel\n2️⃣ Levantamento de capital\n3️⃣ Investimento\n\nResponde com o número ou escreve como preferires.',
  credito:
    'Perfeito! E qual a faixa de crédito que procuras?\n1️⃣ Até R$ 120 mil\n2️⃣ R$ 120 a R$ 300 mil\n3️⃣ R$ 300 a R$ 500 mil\n4️⃣ R$ 500 a R$ 900 mil\n5️⃣ Acima de R$ 900 mil',
  renda:
    'E qual é a tua renda mensal aproximada?\n1️⃣ Até R$ 3.500\n2️⃣ R$ 3.500 a R$ 7.000\n3️⃣ R$ 7.000 a R$ 10.500\n4️⃣ R$ 10.500 a R$ 14.000\n5️⃣ Acima de R$ 14.000',
  aporte:
    'E quanto consegues dar de entrada / aporte?\n1️⃣ Até R$ 15.000\n2️⃣ R$ 15.000 a R$ 50.000\n3️⃣ R$ 50.000 a R$ 90.000\n4️⃣ R$ 90.000 a R$ 125.000\n5️⃣ Acima de R$ 125.000',
  nome: 'Só falta uma coisa: qual é o teu nome? 🙂',
};

const OPCOES = {
  objetivo: ['Aquisição de imóvel', 'Levantamento de capital', 'Investimento'],
  credito: ['Até R$ 120 mil', 'R$ 120 a R$ 300 mil', 'R$ 300 a R$ 500 mil', 'R$ 500 a R$ 900 mil', 'Acima de R$ 900 mil'],
  renda: ['Até R$ 3.500', 'R$ 3.500 a R$ 7.000', 'R$ 7.000 a R$ 10.500', 'R$ 10.500 a R$ 14.000', 'Acima de R$ 14.000'],
  aporte: ['Até R$ 15.000', 'R$ 15.000 a R$ 50.000', 'R$ 50.000 a R$ 90.000', 'R$ 90.000 a R$ 125.000', 'Acima de R$ 125.000'],
};

const REPETE = {
  objetivo: 'Não consegui entender. Podes responder com o número?\n1️⃣ Aquisição de imóvel\n2️⃣ Levantamento de capital\n3️⃣ Investimento',
  credito: 'Não consegui entender. Escolhe uma faixa, por favor:\n1️⃣ Até R$ 120 mil\n2️⃣ R$ 120 a R$ 300 mil\n3️⃣ R$ 300 a R$ 500 mil\n4️⃣ R$ 500 a R$ 900 mil\n5️⃣ Acima de R$ 900 mil',
  renda: 'Não consegui entender. Escolhe a tua faixa de renda:\n1️⃣ Até R$ 3.500\n2️⃣ R$ 3.500 a R$ 7.000\n3️⃣ R$ 7.000 a R$ 10.500\n4️⃣ R$ 10.500 a R$ 14.000\n5️⃣ Acima de R$ 14.000',
  aporte: 'Não consegui entender. Escolhe o valor do aporte:\n1️⃣ Até R$ 15.000\n2️⃣ R$ 15.000 a R$ 50.000\n3️⃣ R$ 50.000 a R$ 90.000\n4️⃣ R$ 90.000 a R$ 125.000\n5️⃣ Acima de R$ 125.000',
  nome: 'Só preciso do teu primeiro nome para o consultor te chamar certinho. 🙂',
};

function resumoFinal(dados) {
  return (
    `Obrigado, ${dados.nome}! 🙌 Registei tudo:\n\n` +
    `📌 Objetivo: ${dados.objetivo}\n` +
    `💳 Crédito: ${dados.credito}\n` +
    `💰 Renda: ${dados.renda}\n` +
    `🏦 Aporte: ${dados.aporte}\n\n` +
    'O nosso consultor Lucas vai entrar em contacto contigo pessoalmente para apresentar as melhores opções de carta de crédito. Até já! 😊'
  );
}

// ---------------------------------------------------------------------------
// Lógica da conversa
// ---------------------------------------------------------------------------
async function processarMensagem(telefone, textoRecebido) {
  const texto = (textoRecebido || '').trim();
  let sessao = sessions.get(telefone);

  // Saudação inicial / reinício ("oi", "olá", "menu", "recomeçar")
  const saudacao = /^(oi|ol[aá]|bom dia|boa tarde|boa noite|menu|recome[cç]ar|inicio)$/i.test(texto);
  if (!sessao || saudacao) {
    sessao = { etapa: 'objetivo', dados: {} };
    sessions.set(telefone, sessao);
    return PERGUNTAS.objetivo;
  }

  const etapa = sessao.etapa;

  if (etapa === 'nome') {
    // Nome: aceitar texto livre com pelo menos 2 letras (sem IA — é só um nome)
    const nome = texto.replace(/[^A-Za-zÀ-ÿ' -]/g, '').trim();
    if (nome.length >= 2) {
      sessao.dados.nome = nome.split(' ')[0]; // só o primeiro nome
      sessao.etapa = 'fim';
      sessions.delete(telefone); // conversa concluída; próxima mensagem recomeça
      console.log(`[Lead qualificado] ${telefone}:`, JSON.stringify(sessao.dados));
      return resumoFinal(sessao.dados);
    }
    return REPETE.nome;
  }

  if (etapa === 'fim') {
    return 'Obrigado! O consultor Lucas já vai falar contigo. Se precisares de alguma coisa, é só escrever aqui. 😊';
  }

  // Etapas com opções fechadas: tentar IA primeiro, depois regras de recurso
  const valorIA = await classificarComIA(
    `O utilizador está a responder a: "${PERGUNTAS[etapa]}"`,
    OPCOES[etapa],
    texto
  );
  const valor = valorIA || classificarSemIA(etapa, texto);

  if (!valor) return REPETE[etapa];

  sessao.dados[etapa] = valor;
  const proxima = { objetivo: 'credito', credito: 'renda', renda: 'aporte', aporte: 'nome' }[etapa];
  sessao.etapa = proxima;
  return PERGUNTAS[proxima];
}

// ---------------------------------------------------------------------------
// Rotas HTTP
// ---------------------------------------------------------------------------
// Saúde / teste rápido
app.get('/', (req, res) => {
  res.send('Bot NN Corretora a funcionar. Webhook em /webhook.');
});

// Verificação do webhook (a Meta chama este GET quando ligas o webhook)
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[Webhook] Verificação OK.');
    return res.status(200).send(challenge);
  }
  console.warn('[Webhook] Verificação falhou (token errado?).');
  return res.sendStatus(403);
});

// Receber mensagens (a Meta chama este POST a cada mensagem recebida)
app.post('/webhook', async (req, res) => {
  // Responder já à Meta para não haver reenvio por timeout
  res.sendStatus(200);
  console.log('[Webhook] POST recebido:', JSON.stringify(req.body).slice(0, 800));

  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    if (!value?.messages) {
      console.log('[Webhook] POST sem mensagens (status/leitura?) — ignorado.');
      return; // ex.: confirmação de leitura, status — ignorar
    }

    for (const msg of value.messages) {
      console.log('[Webhook] Mensagem de', msg.from, 'tipo', msg.type, 'texto:', (msg.text?.body || '').slice(0, 200));
      if (msg.type !== 'text') {
        await enviarMensagem(msg.from, 'Por aqui consigo responder a mensagens de texto. Escreve a tua resposta, por favor. 😊');
        continue;
      }
      const resposta = await processarMensagem(msg.from, msg.text?.body || '');
      console.log('[Webhook] Resposta preparada para', msg.from, ':', resposta.slice(0, 200));
      const ok = await enviarMensagem(msg.from, resposta);
      console.log('[Webhook] Envio para', msg.from, ok ? 'OK' : 'FALHOU');
    }
  } catch (err) {
    console.error('[Webhook] Erro ao processar:', err);
  }
});

// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`Bot NN Corretora a correr na porta ${PORT}`);
  console.log(`Webhook: GET/POST /webhook (VERIFY_TOKEN configurado: ${VERIFY_TOKEN ? 'sim' : 'não'})`);
});
