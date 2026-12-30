// Adaptador de IA para el chat. Función principal: getAIReply(history, user).
//
// - Las respuestas las escribe la función del servidor /api/chat (api/chat.js),
//   con un modelo de IA en Cloudflare. Las claves y el prompt viven allí; desde
//   aquí solo se manda la conversación con el token de la sesión.
// - Si el servidor no está configurado, falla o se acaba el cupo del día, el
//   chat contesta con respuestas preparadas según el tono del mensaje: la app
//   funciona igual sin IA.
// - Los mensajes que hablan de hacerse daño no se envían: reciben siempre la
//   respuesta fija con el 024 y el 112.

import { isCrisis } from "./crisis";

// VITE_AI_PROXY_URL solo hace falta para apuntar a otro servidor (por ejemplo,
// desde la app nativa, que no se sirve desde Vercel).
const PROXY_URL = import.meta.env.VITE_AI_PROXY_URL || "/api/chat";
const SERVER_TIMEOUT_MS = 25_000;

// Respuestas del modo fallback (sin IA conectada). No entienden el mensaje,
// pero sí su tono y su tema aproximados: así una buena noticia no recibe una
// respuesta de consuelo. Lenguaje inclusivo (nada de "solo/sola").
const REPLIES = {
  greeting: [
    "¡Hola! Me alegra verte por aquí. ¿Cómo ha ido tu día?",
    "Hola, qué bien que te des este momento. Cuéntame, ¿cómo estás hoy?",
  ],
  thanks: [
    "Gracias a ti por darte este rato. Aquí estaré cuando lo necesites.",
    "De nada. Cuidarte así, aunque sea un momento, ya cuenta mucho.",
  ],
  positive: [
    "¡Qué bien leer eso! Date un momento para saborearlo: los días buenos también merecen quedarse guardados.",
    "Me alegra mucho. ¿Qué crees que ha ayudado a que sea así? Saberlo puede servirte otros días.",
    "Eso suena muy bien. Quédate un instante con esa sensación; te la has ganado.",
    "Qué bonito que lo compartas. Celebrar lo que va bien también es cuidarte.",
  ],
  anxiety: [
    "Suena a que tu cabeza va a mil. Prueba a soltar el aire despacio, más largo de lo que lo coges: le dice a tu cuerpo que puede bajar el ritmo.",
    "La preocupación pesa mucho cuando todo parece urgente. ¿Qué parte de esto depende de ti hoy, y cuál puede esperar?",
    "Es comprensible sentirse así. Si te ayuda, en Relax tienes una respiración guiada para cuando el cuerpo va acelerado.",
    "No hace falta tener todas las respuestas ahora. Nombrar lo que te inquieta, como acabas de hacer, ya le quita algo de fuerza.",
  ],
  sadness: [
    "Siento que estés pasando por esto. La tristeza no necesita prisa; puedes darle su espacio sin juzgarte.",
    "Gracias por contarlo. Cuando algo duele, a veces lo más amable es no exigirse estar bien enseguida.",
    "Te leo. No tienes que llevarlo en soledad: hablarlo con alguien de confianza también puede aliviar.",
    "Lo que sientes es válido. Hoy quizá basta con cuidarte en lo pequeño: comer algo rico, descansar, una ducha caliente.",
  ],
  tired: [
    "Suena agotador. El cansancio también es una señal: quizá tu cuerpo te está pidiendo un poco de pausa.",
    "Cuando se duerme mal, todo pesa más. Esta noche, prueba a dejar el móvil un rato antes y a bajar las luces.",
    "Permítete parar un momento: no tienes que resolverlo todo hoy. Descansar también es avanzar.",
  ],
  anger: [
    "Es normal enfadarse cuando algo parece injusto o te sobrepasa. La rabia suele señalar algo que te importa.",
    "Tiene sentido que te sientas así. Antes de responder a nadie, a veces ayuda soltarlo aquí o salir a caminar un rato.",
    "Frustra mucho cuando las cosas no salen como esperabas. Date permiso para sentirlo sin culparte por ello.",
  ],
  difficult: [
    "Gracias por ponerlo en palabras. Lo que sientes tiene sentido; no estás exagerando.",
    "Es humano sentirse así. Intenta tratarte con la misma amabilidad con la que tratarías a alguien que quieres.",
    "Suena a que has cargado con mucho. No hace falta poder con todo a la vez; a veces basta un paso pequeño.",
    "Sentirte así no significa que estés fallando. Los días difíciles también forman parte del camino, y aquí estás.",
  ],
  neutral: [
    "Gracias por contármelo. ¿Y tú cómo te has sentido con eso?",
    "Te leo. Si te apetece, cuéntame un poco más: ¿qué es lo que más te ha marcado hoy?",
    "Reconocer cómo va tu día ya es un acto de cuidado. ¿Qué te gustaría llevarte de él?",
    "Aquí tienes espacio para lo que necesites: desahogarte, ordenar ideas o simplemente contar tu día.",
  ],
};

const CRISIS_REPLY =
  "Siento mucho que estés pasando por algo tan difícil, y gracias por decirlo. " +
  "No tienes que pasar por esto en soledad: habla con alguien de confianza o " +
  "llama al 024, gratuito, confidencial y disponible las 24 horas. Si hay un " +
  "peligro inmediato, llama al 112. Aquí sigo contigo.";

// Palabras por tema (sin tildes). Las de "prefijos" valen al inicio de una
// palabra (ansie → ansiedad, ansiosa…); las "exactas", solo enteras.
const TOPICS = {
  anxiety: ["ansie", "nervios", "estres", "agobi", "preocup", "miedo", "angusti", "panico", "inquiet", "agobio"],
  sadness: ["triste", "llor", "deprim", "vacio", "soledad", "bajon", "pena", "echo de menos"],
  tired: ["cansad", "agotad", "insomnio", "agotamiento", "no he dormido", "no duermo", "no puedo dormir", "duermo mal", "dormido mal"],
  anger: ["enfad", "rabia", "cabre", "frustr", "harto", "harta", "injust", "odio"],
};
const POSITIVE = ["bien", "mejor", "feliz", "content", "alegr", "genial", "tranquil", "orgullos", "logr", "consegu", "disfrut", "ilusion", "relajad", "agradecid", "estupend", "fenomenal", "maravill", "encant", "descansad", "guay"];
const NEGATIVE_EXACT = ["mal", "malo", "mala", "peor", "fatal", "horrible", "roto", "rota", "dolor", "duele"];
const NEGATORS = ["no", "nada", "ni", "nunca", "tampoco", "sin"];

// Minúsculas y sin tildes. La ñ se protege: NFD la separaría en n + virgulilla.
const normalize = (s) =>
  s.toLowerCase().replace(/ñ/g, "\uE000").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\uE000/g, "ñ");

// Clasifica el último mensaje: crisis, saludo, gracias, positivo, un tema o
// "difícil"/"neutral". Un "no" hasta tres palabras antes invierte el sentido
// ("no estoy bien" no es una buena noticia; "no ha estado mal", sí).
// Exportada para los tests.
export function classify(text) {
  if (isCrisis(text)) return "crisis";
  const t = normalize(text);
  const words = t.match(/[a-zñ]+/g) || [];
  if (words.length <= 4 && /^(hola|buenas|hey|ey|buenos)\b/.test(t)) return "greeting";
  if (words.includes("gracias") && words.length <= 6) return "thanks";

  let pos = 0;
  let neg = 0;
  words.forEach((w, i) => {
    const negated = words.slice(Math.max(0, i - 3), i).some((p) => NEGATORS.includes(p));
    if (POSITIVE.some((p) => w.startsWith(p))) negated ? neg++ : pos++;
    else if (NEGATIVE_EXACT.includes(w)) negated ? pos++ : neg++;
  });
  const topic = Object.keys(TOPICS).find((k) =>
    TOPICS[k].some((p) => (p.includes(" ") ? t.includes(p) : words.some((w) => w.startsWith(p))))
  );
  if (topic) neg++; // un tema difícil pesa como una palabra negativa

  if (pos > neg) return "positive";
  if (topic) return topic;
  return neg > 0 ? "difficult" : "neutral";
}

function pickFallback(history) {
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const kind = classify(lastUser?.text || "");
  if (kind === "crisis") return CRISIS_REPLY;
  // Al azar, pero sin repetir frases ya dichas en esta conversación.
  const said = new Set(history.filter((m) => m.role === "ai").map((m) => m.text));
  const pool = REPLIES[kind];
  const fresh = pool.filter((r) => !said.has(r));
  const options = fresh.length ? fresh : pool;
  return options[Math.floor(Math.random() * options.length)];
}

// Respuesta de /api/chat, o null si no la hay (sin configurar, sin cupo, sin
// conexión…): entonces el chat usa las respuestas preparadas.
async function serverReply(history, user) {
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(PROXY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages: history.slice(-30).map(({ role, text }) => ({ role, text })) }),
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    if (!res.ok) return null; // 503 sin configurar o sin cupo, 429 límite del día…
    const data = await res.json();
    return typeof data?.reply === "string" && data.reply.trim() ? data.reply.trim() : null;
  } catch (err) {
    console.warn("[Pausa] La IA no respondió, se usa una respuesta preparada:", err);
    return null;
  }
}

/**
 * Devuelve la respuesta del acompañante para un historial de mensajes.
 * @param {{role: "user"|"ai", text: string}[]} history
 * @param {import("firebase/auth").User | null} user sesión actual (para el token)
 * @returns {Promise<string>}
 */
export async function getAIReply(history, user) {
  const started = Date.now();
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const reply = classify(lastUser?.text || "") === "crisis" ? null : await serverReply(history, user);
  if (reply) return reply;
  // Un mínimo de "escribiendo…" también para las respuestas preparadas.
  const wait = 700 + Math.random() * 600 - (Date.now() - started);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  return pickFallback(history);
}

/**
 * Resumen breve del día: el primer mensaje de la persona, recortado. No usa la
 * IA para no gastar el cupo diario en algo que casi no se ve.
 * @param {{role: "user"|"ai", text: string}[]} history
 * @returns {Promise<string>}
 */
export async function getChatSummary(history) {
  const firstUser = history.find((m) => m.role === "user");
  const base = firstUser?.text?.trim() || "";
  if (!base) return "";
  return base.length > 90 ? base.slice(0, 87) + "…" : base;
}
