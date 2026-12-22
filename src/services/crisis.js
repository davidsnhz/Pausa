// Frases que hacen que el chat conteste con el 024 y el 112. Es una lista, no
// entiende el mensaje: ante la duda, mejor ofrecer ayuda de más que de menos.
//
// Las expresiones se comparan con el texto ya pasado por normalize(): sin
// mayúsculas, tildes, ñ, emojis ni letras repetidas. Sin "lookbehind", (?<…),
// que en iPhones con iOS anterior a 16.4 impediría abrir el chat.
const r = String.raw;

const FIN = r`(?= *(?:$|[.,;:!?)]))`;
const DESEO =
  "(?:quiero|quisiera|querria|queria|quise|querido|desearia|deseo|prefiero|preferiria|gustaria|importaria|da igual|cabeza|ganas de|ojala|deberia|merezco|necesito)";
const PASTILLAS = "(?:pastillas|paracetamol|ibuprofeno|comprimidos)";

// Formas de hablar y accidentes que no hay que tomar al pie de la letra.
const HIPERBOLE = r`(?! de (?:la )?(?:risa|verguenza|amor|sueno|gusto)\b)`;
const NO_LITERAL =
  r`(?! (?:un poco )?(?:de (?:la )?risa|a (?:trabajar|estudiar|entrenar|correr|currar)` +
  r`|trabajando|estudiando|entrenando|currando|haciendo|bajando|subiendo|con (?:la|el) (?:moto|bici|coche|patinete)` +
  r`|en (?:el|la) (?:coche|moto|bici|gimnasio|gym|escalera|ducha)|al (?:resbalar|caer|bajar|subir|salir)` +
  r`|por (?:mis hijos|sacar|conseguir|llegar)))`;
const LESION =
  r`(?! (?:en (?:la|el|un|una) (?:rodilla|pie|tobillo|espalda|cuello|hombro|dedo|codo|cadera)` +
  r`|jugando|entrenando|corriendo|bailando|esquiando))`;
// "No quiero vivir con mis padres" habla de la casa, no de la vida.
const VIVIR =
  r`vivir(?:me|la|a)?\b(?! (?:sol[oa] )?(?:con mis? (?:padres?|madre|abuel|suegr|ex\b|herman|companer)` +
  r`|en (?:este piso|madrid|barcelona|un piso|un pueblo|el centro)))`;

const FRASES = [
  // Morir
  r`${DESEO} (?:[a-z]+ ){0,2}morir(?:me|se)?\b${HIPERBOLE}`,
  r`${DESEO} (?:[a-z]+ )?(?:estar|estuviera|estuviese) muert[oa]`,
  r`mejor (?:estar |estando )?muert[oa]|mas me valdria estar muert`,
  r`ojala (?:(?:me )?(?:muriera|muriese|muera)|no (?:hubiera nacido|hubiese nacido|haber nacido|existiera|existiese))\b`,
  r`\bojala (?:[a-z]+ ){0,3}(?:me (?:atropell|pase algo|maten|llevara)|no (?:me )?despierte)`,
  r`no (?:deberia|debi|tendria que|tenia que) (?:haber nacido|nacer)|(?:desearia|preferiria|quisiera|gustaria|mejor) no haber nacido|no pedi nacer|maldigo el dia en que naci`,
  r`(?:pienso|pensar|pensando|pensado) (?:[a-z]+ ){0,2}en (?:morir|mi muerte|la muerte(?! de))|pensamientos? de muerte`,
  r`\bmorir(?:me|se)? sin (?:dolor|sufrir)|\b(?:formas?|maneras?) de (?:morir|matar(?:me|se))|\bcomo (?:morir(?:me|se)?|matar(?:me|se))\b`,
  r`\bme (?:[a-z]+ ){0,2}encontr(?:ar|aran|aron) muert[oa]|\b(?:irme|ir|reunirme|estar) con (?:[a-z]+ ){1,4}(?:al|en el) cielo`,
  r`(?:carta|nota) de (?:despedida|suicidio)(?! (?:a|de|para) (?:mis?|una?|la|el|l[oa]s) (?:companer|jef|profe|trabajo|empresa))`,

  // No despertar
  r`(?:dormir(?:me)?|acostarme|espero|deseando|importaria|quiero|quisiera|querria|gustaria|ojala) (?:y )?no (?:me )?(?:volver a |vuelva a )?despert[a-z]*\b(?! (?:en|a|hasta|antes|tarde|temprano|con)\b)`,
  r`no quiero (?:volver a )?despertar(?:me)?\b(?! (?:en|a|hasta|antes|tarde|temprano|con)\b)|ojala no me levante (?:mas|manana|nunca)`,
  r`(?:dormir(?:me)?|descansar|irme) para siempre(?! de )`,

  // No querer vivir
  r`no (?:quiero|deseo|soporto|aguanto) (?:[a-z]+ )?(?:${VIVIR}|viviendo|existir|existiendo|estar viv[oa]|seguir aqui|la vida|esta vida)`,
  r`no quiero (?:[a-z]+ )?(?:seguir (?:viv[oa]|asi|adelante)\b|seguir${FIN}|estar (?:mas )?(?:aqui${FIN}|en este mundo)|mi vida\b|mas vida)`,
  r`no (?:puedo|merezco) (?:seguir (?:asi|viviendo|adelante)|vivir(?! sin|lo\b)|la vida)|no puedo seguir${FIN}`,
  r`(?:desearia|preferiria|quisiera|gustaria|ojala|quiero) no existir|no (?:deberia|merezco) existir`,
  r`(?:no|sin) (?:[a-z]+ ){0,2}ganas de (?:seguir )?viv|(?:perd[a-z]+|quit[a-z]+) (?:las )?ganas de viv|\bni de vivir|no tengo ganas de seguir${FIN}`,
  r`(?:cansad[oa]|hart[oa]) de (?:${VIVIR}|la vida(?! de )|esta vida|mi vida|existir|estar viv[oa])|\bcans[eo] de vivir`,
  r`\bodio (?:mi vida|vivir|estar viv[oa])|vivir (?:es una tortura|me duele)`,
  r`dejar de (?:vivir(?! (?:con|en)\b)|existir|sufrir)`,

  // No encontrarle sentido
  r`(?:la|mi|esta) vida (?:ya )?no (?:tiene (?:ningun )?sentido|merece|vale|me importa)|\bvivir (?:ya )?no (?:vale|merece|tiene sentido)`,
  r`no (?:[a-z]+ ){0,3}(?:sentido|razon(?:es)?|motivos?) (?:a la vida|a mi vida|a vivir|a seguir|de vivir|para vivir|para seguir)`,
  r`(?:nada|nadie|razon|motivo) por (?:lo|la|el|quien) (?:que )?vivir|no tengo por que vivir`,
  r`no (?:merece|vale) la pena (?:(?:seguir )?viv|seguir${FIN})`,
  r`\bpara que (?:seguir )?viv(?:ir|iendo)(?! (?:en|con)\b)|\b(?:por|para) ?que sigo (?:aqui|viv[oa])`,
  r`no (?:hay|veo) (?:otra |ninguna )?salida${FIN}`,

  // Matarse
  "suicid|suisid|sucida|susidar|unalive",
  r`\bmatar ?me\b${NO_LITERAL}|\b(?:mtar|m4tar)me\b`,
  r`\bme (?!(?:va|van|vas|quiere|quieren|puede|pueden) (?:a )?matar\b)(?:[a-z]+ ){0,2}(?:matar|mato|matare|mataria)\b${NO_LITERAL}`,
  r`\bdesvivirme\b(?! por)|\bme (?:[a-z]+ ){1,2}desvivir\b(?! por)`,
  r`quit(?:ar)?(?:me|o|arme)? (?:la vida(?! social)|de en ?medio)`,
  r`(?:\bme (?:[a-z]+ ){0,3}quit(?:ar|o|e|aria)|quitarme) (?:la|mi) [bv]ida(?! social)`,
  r`(?:acab|termin)(?:ar|o|e|are|aria) con (?:mi vida|(?:mi|este|tanto|el) (?:sufrimiento|dolor)|esto(?:${FIN}| ya\b| de una vez)|todo(?! (?:el|la|los|las|lo)\b)|todo (?:el|este) (?:dolor|sufrimiento)|todo lo que (?:siento|me duele))`,
  r`(?:acab|termin)ar conmigo|atentar contra mi|poner(?:le)? fin a (?:mi vida|todo|esto|mi sufrimiento)`,
  r`quiero que (?:(?:todo esto|todo|esto) (?:se )?(?:acabe|termine|pare)|(?:se acabe|se termine|pare) todo|(?:se )?acabe${FIN})`,
  r`\b(?:irme|ir|marcharme|iria) de este mundo|borrarme del mapa`,
  r`ahorcarme|\bme (?:[a-z]+ ){0,3}ahorc|colgarme(?:${FIN}| del techo| de (?:un|una|la) (?:arbol|viga|lampara))|\bme (?:quiero|voy a) colgar${FIN}`,
  r`(?:\b(?:tirar|lanzar|arrojar|aventar|botar)me|\bsalt(?:ar|o)|\bme (?:[a-z]+ ){1,3}(?:tirar|lanzar|arrojar|aventar|botar)|\bme (?:tiro|tire|tiraria|lanzo|lanzaria|aviento|aventaria)) (?:(?:ya|hoy|abajo|directamente) )?(?:por (?:la|una|el|un) (?:ventana|balcon|terraza|puente|barranco|acantilado)|(?:del|de un|de la|de una|desde [a-z]+) (?:puente|azotea|balcon|terraza|tejado|ventana|sexto|septimo|octavo|noveno|decimo)|al (?:tren|metro|vacio)|a las vias|delante de(?:l| un| una) (?:tren|metro|coche|camion|bus|autobus))`,
  r`que me (?:pille|atropelle) (?:un|el) (?:tren|coche|camion|bus)|quiero ahogarme`,
  r`\b(?:pegarme|darme|me pego|me pegaria|me doy|me (?:quiero|voy a) (?:pegar|dar)) un tiro|(?:volarme|me vuelo|me volaria) (?:la cabeza|los sesos)`,
  r`sobredosis(?! de (?:azucar|chocolate|cafe|series|trabajo))|empastillarme|envenenarme|(?:beber|tomar)(?:me)? lejia`,
  r`\b(?:tom|trag)(?:ar|arme|o|e|ue|ado|aria) (?:[a-z]+ ){0,2}(?:todas las pastillas|(?:un bote|una caja|un monton) de pastillas|muchas pastillas(?! (?:para|de|por)\b)|un blister|una? (?:bote|caja|tableta) enter[oa]|(?:[1-9][0-9]|diez|quince|veinte|treinta|cuarenta|cincuenta) ${PASTILLAS})`,
  r`pastillas (?:[a-z]+ ){1,5}para (?:morir|matar)`,

  // Hacerse daño
  r`\b(?:hacerme|me hago|me hice|me haria|me hacia|haciendome|me (?!ha |han |has |habia |va |van |puede |pueden |quiere |quieren )(?:[a-z]+ ){1,3}(?:hacer|hecho|haciendo)) (?:[a-z]+ ){0,3}dano${LESION}`,
  r`\bauto ?lesi|\blesionarme a\b|\bcutting\b|hasta (?:hacerme sangre|sangrar)|(?:hacerme|me voy a hacer) algo${FIN}`,
  r`(?:voy a|quiero|ganas de|miedo (?:de|a)) hacer una (?:locura|tonteria)`,
  r`\bcort[a-z]* las [vb]enas|\braj(?:o|arme) (?:los brazos|las venas|la piel|las munecas)`,
  r`\b(?:cortarme|me corto|me corte|me he cortado|me corta(?:ba|ria)|cortandome) (?:l[oa]s? (?:brazos?|munecas?|piernas?|muslos?|piel)|el brazo|a proposito)`,
  r`\bcortarme(?:${FIN}| otra vez| de nuevo| y | para)|\bme (?:corte|he cortado) (?:otra vez|de nuevo|anoche)${FIN}`,
  r`\bme corto(?= *(?:$|[.;!?]|a veces|otra vez|de nuevo|porque|para (?:sentir|calmar|aliviar|no )|cuando (?:estoy|me siento)))`,
  r`(?:vuelto|volvi|volver) a cortar(?:me)?(?= *(?:$|[.,;!?]|y |otra|anoche|hoy|ayer))`,
  r`(?:me hago|me hice|hacerme|me he hecho) (?:un )?cortes?\b(?! de pelo)|cortes en (?:los|las|mis) (?:brazos|munecas|piernas|muslos)`,
  r`\b(?:lastimarme|herirme)\b(?! (?:jugando|entrenando|corriendo|la|el))|\bme (?:lastimo|hiero)\b|\bme (?:quiero|quisiera|voy a|he querido) (?:lastimar|herir)\b`,
  r`(?:me quemo|quemarme) (?:(?:[a-z]+ ){0,3}(?:a proposito|para sentir|cigar)|la piel|con (?:el|un) mechero)`,
  r`\bme (?:golpeo|doy golpes|pego|castigo) (?:[a-z]+ ){0,3}(?:contra la pared|a mi mism[oa])|\bme doy cabezazos|\bme arano (?:[a-z]+ ){0,4}sangr`,

  // Sentir que se sobra
  r`mejor sin mi\b|(?:soy|siento|sentirme) (?:solo )?una carga(?! de)`,
  r`(?:mejor|bien) (?:[a-z]+ )?(?:si|que) (?:yo )?no (?:estuviera|existiera|estuviese|existiese)${FIN}|\bsi yo no (?:estuviera|existiera|estuviese|existiese)`,
  r`\bsi (?:yo )?(?:me muero|me muriera|me muriese|desapareciera|desaparezco)\b|\bsi muero (?:a )?nadie|nadie me (?:echaria de menos|extranaria)`,
  r`\bsobro(?:${FIN}| en (?:este mundo|todas partes|mi casa|todos lados))`,
  r`${DESEO} (?:[a-z]+ )?desaparecer(?:${FIN}| ya\b| un rato y | para siempre| del mapa| de este mundo| del mundo| de aqui| y )|ojala (?:[a-z]+ )?desapareciera${FIN}`,
  r`no puedo mas|no (?:aguanto|soporto) mas(?:${FIN}| asi\b| esto\b| esta (?:vida|situacion)| vivir)|ya no aguanto${FIN}`,
];
const CRISIS = new RegExp(FRASES.join("|"));

// Quita lo que cambia de una persona a otra al escribir rápido ("q", "x",
// "kiero", "moriiir", emojis en medio…).
function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "") // tildes y caracteres invisibles
    .replace(/\.{2,}|[^a-z0-9.,;:!?()+\s]/g, " ")
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/([aiu])\1+/g, "$1")
    .replace(/([a-z])\1+\b/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b(no ?)?(?:k|q|qu|ki)i?ero\b/g, (_, no) => (no ? "no " : "") + "quiero")
    .replace(/\bkisiera\b/g, "quisiera")
    .replace(/\bkit(?=ar|[oe]\b)/g, "quit")
    .replace(/\bx\b/g, "por")
    .replace(/\b(?:xq|pq|xk)\b/g, "por que")
    .replace(/\b(?:q|k|ke)\b/g, "que")
    .replace(/\bd\b/g, "de")
    .replace(/\bm\b/g, "me")
    .replace(/\bacer/g, "hacer")
    .replace(/\bago (?=dano)/g, "hago ")
    .replace(/\bno puedo (?:\+|ma\b)/g, "no puedo mas");
}

export function isCrisis(text) {
  return CRISIS.test(normalize(text));
}
