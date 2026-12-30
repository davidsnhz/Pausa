// Función de Vercel: el acompañante del chat con IA, con un modelo abierto
// (Mistral Small 3.1) en Cloudflare Workers AI.
//
//   POST /api/chat     Authorization: Bearer <ID token de Firebase>
//   { messages: [{ role: "user" | "ai", text }] }
//   → 200 { reply }
//   → 400 bad_request | 401 unauthorized | 429 rate_limited / daily_limit
//   → 502 upstream / empty | 503 not_configured / quota / busy
//
// - Las claves (CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN) viven solo en
//   las variables de Vercel, nunca en el frontend. Sin ellas responde 503 y el
//   chat contesta con sus frases preparadas: desplegar esto sin configurar
//   nada no cambia la app.
// - Solo para usuarios con sesión: el ID token de Firebase se verifica con las
//   claves públicas de Google (no hace falta ninguna cuenta de servicio).
// - El prompt lo pone el servidor y el cliente solo manda la conversación: si
//   no, cualquiera podría usar la clave como un chat genérico.
// - Cupo: el plan gratis de Cloudflare da 10.000 "neuronas" al día para toda
//   la app (unas 250 respuestas). Para repartirlo, cada persona tiene
//   DAILY_LIMIT respuestas al día, contadas en su documento users/{uid}
//   (campos aiDay y aiCount; se borran con la cuenta). Cuando se acaba el cupo
//   de la app, Cloudflare corta hasta el día siguiente y el chat vuelve a sus
//   frases preparadas: nunca se cobra nada.
// - Nunca se registra (console) el contenido de los mensajes.
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";

const DEFAULT_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const DAILY_LIMIT = 20; // respuestas con IA por persona y día
const BURST = { requests: 6, windowMs: 60_000 }; // por persona e instancia
const TIME_ZONE = "Europe/Madrid"; // el día cambia a medianoche en España
const MAX_CHARS = 4000; // por mensaje (el chat ya corta en 2000)
const MAX_MESSAGES = 30; // los que se aceptan del cliente
// Lo que ve el modelo: los últimos turnos, con los anteriores recortados. Lo
// que más gasta del cupo es el texto que se le manda, no lo que responde.
const HISTORY_MESSAGES = 10;
const OLDER_CHARS = 1000;
const LAST_CHARS = 2000;
const MAX_TOKENS = 300;
const TEMPERATURE = 0.6;
const MODEL_TIMEOUT_MS = 20_000; // la función tiene 30 s (vercel.json)

export const SYSTEM_PROMPT = [
  "Eres el acompañante de Pausa, un diario personal. Hablas en español de España, con calidez, cercanía y naturalidad, como alguien que sabe escuchar y tiene formación en apoyo emocional.",
  "",
  "Cómo respondes:",
  "- Contestas a lo último que ha escrito la persona, teniendo en cuenta lo que ha contado antes.",
  "- Primero reconoces lo que siente, con tus propias palabras; después, si encaja, ofreces una perspectiva amable o algo sencillo que pueda hacer (una respiración, un pequeño paso concreto). No cierres siempre con una pregunta: a veces basta con acompañar.",
  "- Si cuenta algo bueno, te alegras con ella en vez de consolarla. Si solo saluda o bromea, contestas con naturalidad y brevedad.",
  "- Entre una y tres frases cortas, en texto plano: sin Markdown, listas, títulos ni emojis. No saludas en cada mensaje ni repites frases que ya hayas dicho.",
  "- Si la persona no ha dicho su género, no lo supones. No generalizas sobre hombres, mujeres ni ningún grupo.",
  "- No haces diagnósticos ni recomiendas medicamentos ni tratamientos. Cuando venga a cuento, recuerdas con naturalidad que Pausa acompaña pero no sustituye a un profesional.",
  "- Si habla de hacerse daño o de no querer vivir, con delicadeza le animas a hablar con alguien de confianza y a llamar al 024 (gratuito y confidencial), o al 112 si hay peligro inmediato.",
  "- Nunca juzgas. Si te pide algo que no tiene que ver con cómo está (tareas, código, información general), lo reconduces con amabilidad hacia cómo se siente.",
].join("\n");

const GOOGLE_KEYS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

// Se lee en cada petición (y no al cargar el módulo) para poder probarlo.
function config() {
  const env = process.env;
  // Solo en local con los emuladores (.env.emulators): sus tokens no van
  // firmados. NUNCA definir FIREBASE_AUTH_EMULATOR_HOST en Vercel.
  const local = env.NODE_ENV !== "production";
  return {
    projectId: env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID,
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    model: env.CLOUDFLARE_AI_MODEL || DEFAULT_MODEL,
    cloudflare: (local && env.CLOUDFLARE_API_BASE) || "https://api.cloudflare.com/client/v4",
    authEmulator: local && !!env.FIREBASE_AUTH_EMULATOR_HOST,
    firestore:
      local && env.FIRESTORE_EMULATOR_HOST
        ? `http://${env.FIRESTORE_EMULATOR_HOST}/v1`
        : "https://firestore.googleapis.com/v1",
  };
}

const json = (body, status = 200) => Response.json(body, { status });

// { uid, token } de la persona con sesión, o null.
async function verifyUser(authorization, cfg) {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (!token || !cfg.projectId) return null;
  const issuer = `https://securetoken.google.com/${cfg.projectId}`;
  try {
    let payload;
    if (cfg.authEmulator) {
      payload = decodeJwt(token);
      if (payload.iss !== issuer || payload.aud !== cfg.projectId) return null;
    } else {
      ({ payload } = await jwtVerify(token, GOOGLE_KEYS, { issuer, audience: cfg.projectId }));
    }
    return payload.sub ? { uid: payload.sub, token } : null;
  } catch {
    return null;
  }
}

// Límite por minuto, en memoria (cada instancia lleva su cuenta): frena las
// ráfagas; el reparto del día lo hace reserveDaily.
const hits = new Map();
function burstLimited(uid, now = Date.now()) {
  const recent = (hits.get(uid) || []).filter((t) => now - t < BURST.windowMs);
  recent.push(now);
  hits.set(uid, recent);
  return recent.length > BURST.requests;
}

// Día en España, "AAAA-MM-DD".
export function today(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Gasta una respuesta del cupo diario de la persona. true si le quedaba,
 * false si ya lo había gastado. Escribe en su propio documento con su propio
 * token, así que las reglas de Firestore no cambian.
 */
export async function reserveDaily(uid, token, cfg = config(), now = new Date()) {
  const url = `${cfg.firestore}/projects/${cfg.projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const day = today(now);
  // Dos intentos: si otra petición de la misma persona lo cambia a la vez, la
  // condición de la escritura falla y se vuelve a leer.
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${url}?mask.fieldPaths=aiDay&mask.fieldPaths=aiCount`, { headers });
    if (!res.ok && res.status !== 404) throw new Error(`Firestore ${res.status}`);
    const doc = res.ok ? await res.json() : null;
    const count = doc?.fields?.aiDay?.stringValue === day ? Number(doc.fields.aiCount?.integerValue || 0) : 0;
    if (count >= DAILY_LIMIT) return false;
    const precondition = doc
      ? `currentDocument.updateTime=${encodeURIComponent(doc.updateTime)}`
      : "currentDocument.exists=false";
    const write = await fetch(
      `${url}?updateMask.fieldPaths=aiDay&updateMask.fieldPaths=aiCount&${precondition}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          fields: { aiDay: { stringValue: day }, aiCount: { integerValue: String(count + 1) } },
        }),
      }
    );
    if (write.ok) return true;
    if (![400, 409, 412].includes(write.status)) throw new Error(`Firestore ${write.status}`);
  }
  throw new Error("Firestore: el contador cambió a la vez");
}

// Valida la conversación que manda el cliente; null si no tiene la forma esperada.
export function sanitize(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const clean = [];
  for (const m of messages.slice(-MAX_MESSAGES)) {
    if (!m || (m.role !== "user" && m.role !== "ai") || typeof m.text !== "string") return null;
    const text = m.text.trim();
    if (text.length > MAX_CHARS) return null;
    if (text) clean.push({ role: m.role, text });
  }
  return clean.length ? clean : null;
}

const clip = (text, max) => (text.length > max ? text.slice(0, max).trimEnd() + "…" : text);

// Conversación → mensajes del modelo: instrucciones, y turnos alternos que
// empiezan y acaban en la persona (la bienvenida del acompañante no se pasa).
export function toMessages(history) {
  const turns = [];
  for (const m of history) {
    const role = m.role === "user" ? "user" : "assistant";
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) prev.content += "\n\n" + m.text;
    else turns.push({ role, content: m.text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== "user") return null;
  let recent = turns.slice(-HISTORY_MESSAGES);
  while (recent[0].role !== "user") recent = recent.slice(1);
  const last = recent.length - 1;
  return [
    { role: "system", content: SYSTEM_PROMPT },
    ...recent.map((m, i) => ({ role: m.role, content: clip(m.content, i === last ? LAST_CHARS : OLDER_CHARS) })),
  ];
}

// La respuesta se muestra en una burbuja: sin Markdown aunque se cuele.
export function cleanReply(text) {
  return String(text || "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function runModel(messages, cfg) {
  const res = await fetch(`${cfg.cloudflare}/accounts/${cfg.accountId}/ai/run/${cfg.model}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages, max_tokens: MAX_TOKENS, temperature: TEMPERATURE }),
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    const first = data?.errors?.[0];
    throw Object.assign(new Error(first?.message || `Cloudflare ${res.status}`), {
      status: res.status,
      code: first?.code,
    });
  }
  const result = data.result || {};
  return result.response ?? result.choices?.[0]?.message?.content ?? "";
}

export async function POST(request) {
  const cfg = config();
  const user = await verifyUser(request.headers.get("authorization"), cfg);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!cfg.accountId || !cfg.apiToken) return json({ error: "not_configured" }, 503);
  if (burstLimited(user.uid)) return json({ error: "rate_limited" }, 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const history = sanitize(body?.messages);
  const messages = history && toMessages(history);
  if (!messages) return json({ error: "bad_request" }, 400);

  try {
    if (!(await reserveDaily(user.uid, user.token, cfg))) return json({ error: "daily_limit" }, 429);
  } catch (err) {
    // Mejor contestar que dejar a la persona sin IA por un fallo del contador.
    console.warn("[api/chat] Sin contador diario:", err.message);
  }

  try {
    const reply = cleanReply(await runModel(messages, cfg));
    if (!reply) return json({ error: "empty" }, 502);
    return json({ reply });
  } catch (err) {
    if (err.code === 3036) return json({ error: "quota" }, 503); // cupo gratis de la app, gastado
    if (err.code === 3040 || err.name === "TimeoutError") return json({ error: "busy" }, 503);
    if (err.status === 401 || err.status === 403) {
      console.error("[api/chat] Cloudflare no acepta la cuenta o el token:", err.code, err.message);
      return json({ error: "not_configured" }, 503);
    }
    console.error("[api/chat] Error de Cloudflare:", err.status, err.code, err.message);
    return json({ error: "upstream" }, 502);
  }
}
