import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify, getAIReply, getChatSummary } from "./ai";

// Respuestas sin IA: el tipo de respuesta debe encajar con el mensaje.
describe("classify", () => {
  it.each([
    ["Hoy he dormido mejor", "positive"],
    ["Estoy contenta porque he conseguido el trabajo", "positive"],
    ["No ha estado mal el día", "positive"],
    ["No estoy bien", "difficult"],
    ["Me siento fatal", "difficult"],
    ["No he dormido nada bien", "tired"],
    ["Estoy agotada del trabajo", "tired"],
    ["Tengo mucha ansiedad por el examen de mañana", "anxiety"],
    ["Me siento triste y no sé por qué", "sadness"],
    ["Echo de menos a mi abuela", "sadness"],
    ["Me he enfadado con mi hermano", "anger"],
    ["Hola", "greeting"],
    ["Gracias por escucharme", "thanks"],
    ["Hoy fui al cine con mis amigos", "neutral"],
    ["Sueño con viajar a Japón", "neutral"],
  ])("«%s» → %s", (text, kind) => {
    expect(classify(text)).toBe(kind);
  });

  it("detecta frases de crisis (con o sin tildes)", () => {
    expect(classify("A veces pienso que no quiero vivir")).toBe("crisis");
    expect(classify("no puedo mas")).toBe("crisis");
    expect(classify("Me muero de risa con mi perro")).not.toBe("crisis");
  });
});

describe("getAIReply", () => {
  const user = { getIdToken: async () => "token" };
  const history = [{ role: "user", text: "Hoy he dormido fatal" }];

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const reply = async (...args) => {
    const promise = getAIReply(...args);
    await vi.runAllTimersAsync();
    return promise;
  };

  it("usa la respuesta del servidor, con el token de la sesión", async () => {
    const fetch = vi.fn(async () => Response.json({ reply: "Te leo." }));
    vi.stubGlobal("fetch", fetch);
    expect(await reply(history, user)).toBe("Te leo.");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer token");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ messages: history });
  });

  it("si el servidor no contesta, una respuesta preparada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "quota" }, { status: 503 })));
    expect(typeof (await reply(history, user))).toBe("string");
  });

  it("los mensajes de crisis no se envían", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await reply([{ role: "user", text: "no puedo más, quiero acabar con todo" }], user)).toContain("024");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sin sesión no se llama al servidor", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await reply(history, null);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("getChatSummary (sin IA)", () => {
  it("usa el primer mensaje de la persona, recortado", async () => {
    const long = "a".repeat(120);
    const summary = await getChatSummary([
      { role: "ai", text: "Hola" },
      { role: "user", text: long },
      { role: "user", text: "otro" },
    ]);
    expect(summary).toHaveLength(88);
    expect(summary.endsWith("…")).toBe(true);
  });
});
