// Lumière confirmation gate: classifier, language detection and the texts the
// SERVER sends while a cancellation / reschedule waits for the customer's yes.
// SOURCE OF TRUTH. The builders copy createConfirm() verbatim into the engine
// Decide nodes and into the main workflows' confirmation nodes, so it must stay
// self-contained (no require, no globals besides Date/Math/JSON/String).
//
// classify(message) looks at the customer's ACTUAL message, never at the AI:
//   'yes'     - a clear yes (EN/FR/ES/AR), e.g. "yes", "oui je confirme", "sí", "نعم"
//   'no'      - a clear no, e.g. "no", "non merci", "no, mantener", "لا"
//   'unclear' - hesitation or a mixed answer ("maybe", "yes no", "hmm", "👍")
//   'other'   - anything else (a new request, a different time, a question)
function createConfirm() {
  'use strict';
  const words = (s) => s.split(' ').filter(Boolean);
  // Vocabularies go through the same normalization as the messages (so "أؤكد" == "اوكد").
  const set = (s) => new Set(words(base(s)));

  // Single-word vocabularies (written naturally; normalized by set()).
  const YES = set('yes y yeah yea yep yup sure ok okay k confirm confirmed confirming affirmative correct right absolutely definitely oui ouais confirme confirmez confirmer si claro vale confirmo confirmado correcto exacto perfecto' +
    ' نعم ايوه ايوا اي اكيد موافق موافقه اوكي اؤكد تاكيد اكد مؤكد' +
    // Maghrebi Arabic dialects (Latin and Arabic script). Left out on purpose: ايه ("yes" there, "what?" in
    // Egyptian), safi ("ok" or "enough!"), ah / ih (fillers). Words written with digits are never a yes.
    ' ewa iwa iyeh iyyeh wakha waxa wah واه وخا');
  const NO = set('no nope nah not dont never keep non pas garder garde gardez gardons conserver conserve maintenir jamais mantener mantenla mantenlo dejala dejalo nunca' +
    ' لا كلا ابق ابقي اتركه اتركيه لاتلغي لاتغير ابقيه' +
    ' lala mabghitch mabghitsh khalih khaliha لالا مابغيتش ماحبيتش خليه خليها'); // Maghrebi Arabic
  // Words that may appear next to a yes/no without changing its meaning.
  const NEUTRAL = set('please pls plz thanks thank you thx it its that this the my appointment one booking reservation go ahead do please_do and so yes_please' +
    ' cancel cancelling cancellation move change reschedule it\'s' +
    ' merci svp stp sil vous plait te plait je le la mon ma rendez vous rdv rendezvous annuler annulez annule annulation deplacer deplacez deplace changer changez allez y vas' +
    ' gracias por favor la lo mi cita cancelar cancelala cancelalo cambiar cambiala cambialo mover muevela muevelo adelante' +
    ' من فضلك لو سمحت شكرا شكرًا الموعد موعدي الغ الغي الغاء الإلغاء الغيه انقل انقله غير غيره نقل تغيير النقل' +
    ' khti khouya sahit saha sahha annuli annulih annuliha صحيت صحا خويا ختي'); // Maghrebi Arabic
  const UNSURE = set('maybe perhaps hmm hm hmmm mmm idk unsure possibly dunno peutetre bof hesite hesiter quizas quiza talvez acaso ربما يمكن مدري');
  const PHRASES = [
    // multi-word expressions, mapped to a single token before matching
    [/\b(go ahead|of course|that s right|thats right|sounds good|yes please|do it|please do)\b/g, ' yes '],
    // French elisions ("c'est", "d'accord" become "c est", "d accord"): whole expressions first,
    // so "oui, c'est d'accord" is a yes and not "oui c est oui" with two unknown words.
    [/\b(ce n est pas la peine|c est non|pas question|surtout pas)\b/g, ' non '],
    [/\b(c est d accord|c est ok|c est okay|c est bon|c est parfait|c est correct|c est juste|c est exact|c est ca|c est cela|c est confirme|ca marche|ca me va|ca roule|ca me convient)\b/g, ' oui '],
    [/\b(d accord|c est bon|cest bon|bien sur|allez y|vas y|tout a fait)\b/g, ' oui '],
    [/\b(de acuerdo|por supuesto|desde luego|esta bien|adelante|claro que si)\b/g, ' si '],
    [/\b(no thanks|no thank you|not now|dont do it|do not|don t|no need)\b/g, ' no '],
    [/\b(non merci|pas maintenant|ne pas|n annulez pas|ne l annulez pas|laissez le|laisse le|laissez la)\b/g, ' non '],
    [/\b(no gracias|mejor no|ahora no|no lo hagas|dejala como esta)\b/g, ' no '],
    [/\b(not sure|i don ?t know|i dont know|no idea|let me think|je ne sais pas|je sais pas|pas sur|no se|no estoy seguro|no estoy segura|deja que lo piense)\b/g, ' maybe '],
    // Arabic (normalized spelling; longest alternatives first - \b does not work for Arabic)
    [/(لا اعرف|مش متاكد|لست متاكدا|لست متاكده|ما ادري|لا ادري)/g, ' ربما '],
    [/(لا تلغيه|لا تلغي|لا تغيره|لا تغير|لا تنقله|لا تنقل)/g, ' لا '],
  ];

  function normalize(s) {
    let t = base(s);
    for (const [re, to] of PHRASES) t = t.replace(re, to);
    return t.replace(/\s+/g, ' ').trim();
  }
  function base(s) {
    let t = String(s == null ? '' : s).toLowerCase();
    t = t.normalize ? t.normalize('NFD').replace(/[̀-ͯ]/g, '') : t; // strip Latin accents
    t = t.replace(/[،؛؟٪-٭۔]/g, ' ') // Arabic punctuation (، ؛ ؟ ٪ ۔)
      .replace(/[ً-ٰٕـ]/g, '') // Arabic tashkeel, hamza marks (split off by NFD) + tatweel
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'ؤ');
    t = t.replace(/✅|✔️?|☑️?/g, ' yes ').replace(/❌|✖️?/g, ' no ');
    return t.replace(/['’`]/g, ' ').replace(/[^a-z0-9؀-ۿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function classify(message) {
    const raw = String(message == null ? '' : message);
    if (/\d/.test(raw)) return raw.trim().length ? 'other' : 'unclear'; // a time/date = a different request
    const t = normalize(raw);
    if (!t) return 'unclear'; // only emoji / punctuation, e.g. "👍" or "?"
    const tok = words(t);
    if (tok.length > 8) return 'other';
    let y = 0, n = 0, u = 0, other = 0;
    for (const w of tok) {
      if (YES.has(w)) y++;
      else if (NO.has(w)) n++;
      else if (UNSURE.has(w)) u++;
      else if (!NEUTRAL.has(w)) other++;
    }
    if (other) return (y || n || u) && other <= 1 && tok.length <= 3 ? 'unclear' : 'other';
    if (u || (y && n)) return 'unclear';
    if (y) return 'yes';
    if (n) return 'no';
    return 'unclear'; // only neutral words, e.g. "cancel", "please"
  }

  const FR = set('oui non je vous votre merci bonjour annuler annulez rendez rdv deplacer garder confirme svp stp est pas mon ma');
  const ES = set('si gracias vale quiero cita cancelar cambiar mover claro por favor mi hola confirmo dejala mantener');
  const EN = set('yes please thanks cancel keep move my appointment the confirm hello hi sure okay');
  // Maghrebi Arabic (Algerian / Moroccan / Tunisian dialect) markers: words that are clearly dialect
  // and not ordinary French / Spanish / English / Modern Standard Arabic. Left out on purpose:
  // salam, daba, fin, ana (other languages), نحب ("we love"), ليوم ("for the day"), توا, درك, مليح.
  // Used to RECOGNISE the dialect: it is understood, and answered in French (never in the dialect).
  const DZ_LATIN = new Set(['kayen', 'kayn', 'kain', 'kayna', 'wach', 'wech', 'wesh', 'wash', 'bghit', 'bghina', 'nheb', 'nhab', 'nhebb',
    '3andkom', '3andek', '3ndkom', 'andkom', 'ghedwa', 'ghodwa', 'ghadwa', 'lyoum', 'lyouma', 'chhal', 'ch7al', 'sh7al', 'chhel', 'bezaf', 'bzaf',
    'mlih', 'mzyan', 'mezyan', 'sahit', 'khti', 'khouya', 'wakha', 'waxa', 'ewa', 'labas', 'rani', 'raki', 'kifach', 'kifash', 'imta', 'wa9tach',
    'waqtach', 'lwa9t', 'machi', 'walo', 'smiti', 'smiyti', 'barcha', 'tawa', 'nchoufek', 'ntsena', 'bsaha', 'yaatik', 'ya3tik', 'mabghitch',
    'dyal', 'dial', 'ta3', 'nta3', 'blasa', 'blassa', 'bach', 'kifah', 'aslema', 'famma', '3afak', 'chokran',
    '3la', '3and', '3andi', '3endi', '3ndi', '3lach', '3lah', '7ta', '7na', '9bel', '3ad',
    'afak', 'wa3er', 'wa3ra', 'kidayer', 'kidayra', 'bsah', 'chkoun', 'chkon']); // a word that STARTS with 3/7/9 is listed here: a pattern would also match "3pm" or "7th"
  const DZ_ARABIC = new Set(['كاين', 'كاينة', 'كاينه', 'واش', 'بغيت', 'غدوة', 'غدوه', 'شحال', 'بزاف', 'مزيان', 'صحيت', 'ختي', 'خويا', 'وخا', 'راني',
    'كيفاش', 'وقتاش', 'دابا', 'ماشي', 'والو', 'برشا', 'نتلاقاو', 'ديال', 'تاع', 'نتاع', 'بلاصة', 'بلاصه', 'هاني', 'باش', 'نلغي', 'تاعي', 'تاعك',
    'عافاك', 'واعر', 'واعرة', 'واعره', 'علاش', 'شكون', 'كيداير', 'كيدايرة', 'فين', 'بصح', 'نتا', 'نتي']);
  // Arabizi: a 3 / 7 / 9 standing for ع / ح / ق between letters ("m3ak", "sa7a", "wa9t").
  const ARABIZI = /(^|[^a-z0-9])[a-z]+[379][a-z]+(?![a-z0-9])/i;
  function isMaghrebi(message) {
    const raw = String(message == null ? '' : message).toLowerCase();
    const tokens = raw.split(/[^a-z0-9؀-ۿ]+/).filter(Boolean);
    return tokens.some((t) => DZ_LATIN.has(t) || DZ_ARABIC.has(t)) || ARABIZI.test(raw);
  }
  function detectLang(message) {
    const raw = String(message == null ? '' : message);
    // The dialect (either script, alone or mixed with French) is answered in French.
    if (isMaghrebi(raw)) return 'fr';
    if (/[؀-ۿ]/.test(raw)) return 'ar';
    if (/[¿¡ñ]/i.test(raw)) return 'es';
    const tok = words(normalize(raw));
    let f = 0, e = 0, g = 0;
    for (const w of tok) { if (FR.has(w)) f++; if (ES.has(w)) e++; if (EN.has(w)) g++; }
    if (/\b(sí)\b/i.test(raw)) e += 2;
    const best = Math.max(f, e, g);
    if (!best) return '';
    if (f === best && f > e && f > g) return 'fr';
    if (e === best && e > f && e > g) return 'es';
    if (g === best && g > f && g > e) return 'en';
    return '';
  }

  // ---------------------------------------------------------------- texts
  const DAYS = {
    en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
    es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
    ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  };
  const MONTHS = {
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
    es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  };
  const L = (lang) => (DAYS[lang] ? lang : 'en');
  // Z = createZone(salon timezone, DateTime) (engine/zone.js): the wall clock in the salon's
  // time zone at that very moment (GMT or BST in London). Without it no date is ever written
  // (fail closed: the calling node stops and the customer gets the usual fallback reply).
  function zp(ms, Z) {
    if (!Z || Z.ok !== true || typeof Z.parts !== 'function') throw new Error('confirm: the salon time zone is not available');
    return Z.parts(Number(ms));
  }
  // English: 12-hour clock ("3pm", "3:30pm", "12pm" = noon, "12am" = midnight).
  // French, Spanish and Arabic: 24-hour clock ("15:00").
  function clock(p, lang) {
    const p2 = (n) => String(n).padStart(2, '0');
    if (L(lang) !== 'en') return p2(p.h) + ':' + p2(p.mi);
    return (p.h % 12 || 12) + (p.mi ? ':' + p2(p.mi) : '') + (p.h < 12 ? 'am' : 'pm');
  }
  function when(ms, lang, Z) {
    const d = zp(ms, Z);
    const l = L(lang);
    const day = DAYS[l][d.wd], date = d.d, mon = MONTHS[l][d.mo - 1], t = clock(d, l);
    if (l === 'en') return day + ' ' + date + ' ' + mon + ' at ' + t;
    if (l === 'fr') return day + ' ' + date + ' ' + mon + ' à ' + t;
    if (l === 'es') return day + ' ' + date + ' de ' + mon + ' a las ' + t;
    return day + ' ' + date + ' ' + mon + ' الساعة ' + t;
  }
  // "“Women's haircut”" - the appointment's service in the reply language (from the catalogue, sl),
  // else the service line as written in the calendar, else the appointment title.
  function what(rec, lang) {
    const sl = rec && rec.sl && typeof rec.sl === 'object' ? String(rec.sl[L(lang)] || rec.sl.en || '') : '';
    const name = String(sl || (rec && (rec.svc || rec.sum)) || '').replace(/[{}"<>]/g, '').trim();
    return name ? '“' + name + '”' : '';
  }
  const T = {
    en: {
      askCancel: (w, a) => 'Just to confirm: do you want to cancel your appointment ' + w + ' on ' + a + '? Please reply Yes or No.',
      askMove: (w, a, b) => 'Just to confirm: do you want to move your appointment ' + w + ' from ' + a + ' to ' + b + '? Please reply Yes or No.',
      unclear: 'Sorry, I need a clear answer before I change anything.',
      voiceOnly: 'For your security, a voice message cannot confirm this change. Please type Yes or No.',
      doneCancel: (w, a) => 'Done: your appointment ' + w + ' on ' + a + ' has been cancelled. Would you like to book another time?',
      doneMove: (w, a, b) => 'Done: your appointment ' + w + ' is now on ' + b + ' (instead of ' + a + '). See you then!',
      kept: (w, a) => 'No problem, nothing was changed: your appointment ' + w + ' on ' + a + ' stays as it is. Can I help with anything else?',
      expired: (act) => 'That confirmation request has expired, so nothing was changed. If you still want to ' + (act === 'cancel' ? 'cancel' : 'move') + ' your appointment, just tell me again.',
      invalid: (why) => 'I could not complete that change, so nothing was changed (' + why + '). Please tell me again what you would like to do.',
      unknown: 'Sorry, I could not confirm the result of that change. Please ask me "When is my appointment?" in a moment, or contact the salon.',
      alreadyCancel: (w, a) => 'That is already done: your appointment ' + w + ' on ' + a + ' was cancelled. Nothing else was changed.',
      alreadyMove: (w, a, b) => 'That is already done: your appointment ' + w + ' is on ' + b + ' (moved from ' + a + '). Nothing else was changed.',
      askChange: (w, a, b, n, m, e) => 'Just to confirm: do you want to change your appointment ' + w + ' on ' + a + ' to: ' + n + ' - ' + m + ' minutes in total, on ' + b + ' (until ' + e + ')? Please reply Yes or No.',
      doneChange: (w, a, b, n, m, e) => 'Done: your appointment is now ' + n + ' on ' + b + ' (until ' + e + '), instead of ' + w + ' on ' + a + '. See you then!',
      alreadyChange: (w, a, b, n, m, e) => 'That is already done: your appointment is ' + n + ' on ' + b + ' (until ' + e + '), changed from ' + w + ' on ' + a + '. Nothing else was changed.',
      why: { appointment_changed: 'the appointment changed in the meantime', conflict: 'that new time is no longer free', default: 'the confirmation is no longer valid' },
      chips: { cancel: ['Yes, cancel it', 'No, keep it'], reschedule: ['Yes, move it', 'No, keep it'], change: ['Yes, change it', 'No, keep it'], afterCancel: ['Book a new appointment', 'Do you have any availability this Saturday?'], after: ['When is my appointment?', 'That\'s all, thank you'] },
    },
    fr: {
      askCancel: (w, a) => 'Pour confirmer : voulez-vous annuler votre rendez-vous ' + w + ' du ' + a + ' ? Répondez Oui ou Non.',
      askMove: (w, a, b) => 'Pour confirmer : voulez-vous déplacer votre rendez-vous ' + w + ' du ' + a + ' au ' + b + ' ? Répondez Oui ou Non.',
      unclear: 'Désolée, j\'ai besoin d\'une réponse claire avant de changer quoi que ce soit.',
      voiceOnly: 'Pour votre sécurité, un message vocal ne peut pas confirmer ce changement. Écrivez Oui ou Non.',
      doneCancel: (w, a) => 'C\'est fait : votre rendez-vous ' + w + ' du ' + a + ' est annulé. Souhaitez-vous prendre un autre rendez-vous ?',
      doneMove: (w, a, b) => 'C\'est fait : votre rendez-vous ' + w + ' est maintenant le ' + b + ' (au lieu du ' + a + '). À bientôt !',
      kept: (w, a) => 'Très bien, rien n\'a changé : votre rendez-vous ' + w + ' du ' + a + ' est maintenu. Puis-je vous aider pour autre chose ?',
      expired: (act) => 'Cette demande de confirmation a expiré, rien n\'a changé. Si vous souhaitez toujours ' + (act === 'cancel' ? 'annuler' : 'déplacer') + ' votre rendez-vous, redites-le-moi.',
      invalid: (why) => 'Je n\'ai pas pu effectuer ce changement, rien n\'a changé (' + why + '). Redites-moi ce que vous souhaitez faire.',
      unknown: 'Désolée, je n\'ai pas pu vérifier le résultat de ce changement. Demandez-moi « Quand est mon rendez-vous ? » dans un instant, ou contactez le salon.',
      alreadyCancel: (w, a) => 'C\'est déjà fait : votre rendez-vous ' + w + ' du ' + a + ' a été annulé. Rien d\'autre n\'a changé.',
      alreadyMove: (w, a, b) => 'C\'est déjà fait : votre rendez-vous ' + w + ' est le ' + b + ' (déplacé du ' + a + '). Rien d\'autre n\'a changé.',
      askChange: (w, a, b, n, m, e) => 'Pour confirmer : voulez-vous modifier votre rendez-vous ' + w + ' du ' + a + ' en : ' + n + ' - ' + m + ' minutes au total, le ' + b + ' (jusqu\'à ' + e + ') ? Répondez Oui ou Non.',
      doneChange: (w, a, b, n, m, e) => 'C\'est fait : votre rendez-vous est maintenant ' + n + ' le ' + b + ' (jusqu\'à ' + e + '), au lieu de ' + w + ' du ' + a + '. À bientôt !',
      alreadyChange: (w, a, b, n, m, e) => 'C\'est déjà fait : votre rendez-vous est ' + n + ' le ' + b + ' (jusqu\'à ' + e + '), modifié depuis ' + w + ' du ' + a + '. Rien d\'autre n\'a changé.',
      why: { appointment_changed: 'le rendez-vous a changé entre-temps', conflict: 'ce nouvel horaire n\'est plus libre', default: 'la confirmation n\'est plus valable' },
      chips: { cancel: ['Oui, annuler', 'Non, garder'], reschedule: ['Oui, déplacer', 'Non, garder'], change: ['Oui, modifier', 'Non, garder'], afterCancel: ['Prendre un nouveau rendez-vous', 'Avez-vous des disponibilités samedi ?'], after: ['Quand est mon rendez-vous ?', 'C\'est tout, merci'] },
    },
    es: {
      askCancel: (w, a) => 'Para confirmar: ¿quieres cancelar tu cita ' + w + ' del ' + a + '? Responde Sí o No.',
      askMove: (w, a, b) => 'Para confirmar: ¿quieres mover tu cita ' + w + ' del ' + a + ' al ' + b + '? Responde Sí o No.',
      unclear: 'Perdona, necesito una respuesta clara antes de tocar nada.',
      voiceOnly: 'Por tu seguridad, una nota de voz no puede confirmar este cambio. Escribe Sí o No.',
      doneCancel: (w, a) => 'Hecho: tu cita ' + w + ' del ' + a + ' ha sido cancelada. ¿Quieres reservar otra hora?',
      doneMove: (w, a, b) => 'Hecho: tu cita ' + w + ' es ahora el ' + b + ' (en lugar del ' + a + '). ¡Hasta pronto!',
      kept: (w, a) => 'Sin problema, no se ha tocado nada: tu cita ' + w + ' del ' + a + ' se mantiene. ¿Te ayudo con algo más?',
      expired: (act) => 'Esta solicitud de confirmación ha caducado, así que no se ha tocado nada. Si aún quieres ' + (act === 'cancel' ? 'cancelar' : 'mover') + ' tu cita, dímelo de nuevo.',
      invalid: (why) => 'No he podido hacer ese cambio, así que no se ha tocado nada (' + why + '). Dime de nuevo qué quieres hacer.',
      unknown: 'Perdona, no he podido comprobar el resultado de ese cambio. Pregúntame «¿Cuándo es mi cita?» en un momento, o contacta con el salón.',
      alreadyCancel: (w, a) => 'Ya está hecho: tu cita ' + w + ' del ' + a + ' fue cancelada. No se ha cambiado nada más.',
      alreadyMove: (w, a, b) => 'Ya está hecho: tu cita ' + w + ' es el ' + b + ' (movida desde el ' + a + '). No se ha cambiado nada más.',
      askChange: (w, a, b, n, m, e) => 'Para confirmar: ¿quieres cambiar tu cita ' + w + ' del ' + a + ' a: ' + n + ' - ' + m + ' minutos en total, el ' + b + ' (hasta las ' + e + ')? Responde Sí o No.',
      doneChange: (w, a, b, n, m, e) => 'Hecho: tu cita es ahora ' + n + ' el ' + b + ' (hasta las ' + e + '), en lugar de ' + w + ' del ' + a + '. ¡Hasta pronto!',
      alreadyChange: (w, a, b, n, m, e) => 'Ya está hecho: tu cita es ' + n + ' el ' + b + ' (hasta las ' + e + '), cambiada desde ' + w + ' del ' + a + '. No se ha cambiado nada más.',
      why: { appointment_changed: 'la cita ha cambiado entretanto', conflict: 'esa nueva hora ya no está libre', default: 'la confirmación ya no es válida' },
      chips: { cancel: ['Sí, cancelar', 'No, mantener'], reschedule: ['Sí, mover', 'No, mantener'], change: ['Sí, cambiar', 'No, mantener'], afterCancel: ['Reservar una nueva cita', '¿Tenéis disponibilidad este sábado?'], after: ['¿Cuándo es mi cita?', 'Eso es todo, gracias'] },
    },
    ar: {
      askCancel: (w, a) => 'للتأكيد: هل تريد إلغاء موعدك ' + w + ' يوم ' + a + '؟ يرجى الرد بنعم أو لا.',
      askMove: (w, a, b) => 'للتأكيد: هل تريد نقل موعدك ' + w + ' من ' + a + ' إلى ' + b + '؟ يرجى الرد بنعم أو لا.',
      unclear: 'عذرًا، أحتاج إلى إجابة واضحة قبل أي تغيير.',
      voiceOnly: 'لأمانك، لا يمكن لرسالة صوتية تأكيد هذا التغيير. يرجى كتابة نعم أو لا.',
      doneCancel: (w, a) => 'أُلغي موعدك ' + w + ' يوم ' + a + '. هل تريد حجز موعد آخر؟',
      doneMove: (w, a, b) => 'أصبح موعدك ' + w + ' يوم ' + b + ' (بدلًا من ' + a + '). نراك قريبًا!',
      kept: (w, a) => 'حسنًا، لم يتغير شيء: موعدك ' + w + ' يوم ' + a + ' باقٍ كما هو. هل يمكنني مساعدتك في شيء آخر؟',
      expired: (act) => 'انتهت صلاحية طلب التأكيد، لذلك لم يتغير شيء. إذا كنت لا تزال تريد ' + (act === 'cancel' ? 'إلغاء' : 'نقل') + ' موعدك، أخبرني مرة أخرى.',
      invalid: (why) => 'لم أتمكن من إجراء هذا التغيير، لذلك لم يتغير شيء (' + why + '). أخبرني مرة أخرى بما تريد.',
      unknown: 'عذرًا، لم أتمكن من التحقق من نتيجة هذا التغيير. اسألني «متى موعدي؟» بعد قليل، أو تواصل مع الصالون.',
      alreadyCancel: (w, a) => 'تم ذلك بالفعل: أُلغي موعدك ' + w + ' يوم ' + a + '. لم يتغير شيء آخر.',
      alreadyMove: (w, a, b) => 'تم ذلك بالفعل: موعدك ' + w + ' أصبح يوم ' + b + ' (بدلًا من ' + a + '). لم يتغير شيء آخر.',
      askChange: (w, a, b, n, m, e) => 'للتأكيد: هل تريد تغيير موعدك ' + w + ' يوم ' + a + ' إلى: ' + n + ' - ' + m + ' دقيقة في المجموع، يوم ' + b + ' (حتى ' + e + ')؟ يرجى الرد بنعم أو لا.',
      doneChange: (w, a, b, n, m, e) => 'تم: أصبح موعدك ' + n + ' يوم ' + b + ' (حتى ' + e + ')، بدلًا من ' + w + ' يوم ' + a + '. نراك قريبًا!',
      alreadyChange: (w, a, b, n, m, e) => 'تم ذلك بالفعل: موعدك أصبح ' + n + ' يوم ' + b + ' (حتى ' + e + ')، بدلًا من ' + w + ' يوم ' + a + '. لم يتغير شيء آخر.',
      why: { appointment_changed: 'تغيّر الموعد في هذه الأثناء', conflict: 'الوقت الجديد لم يعد متاحًا', default: 'التأكيد لم يعد صالحًا' },
      chips: { cancel: ['نعم، ألغِ الموعد', 'لا، أبقِ الموعد'], reschedule: ['نعم، انقل الموعد', 'لا، أبقِ الموعد'], change: ['نعم، غيّر الموعد', 'لا، أبقِ الموعد'], afterCancel: ['حجز موعد جديد', 'هل لديكم مواعيد متاحة يوم السبت؟'], after: ['متى موعدي؟', 'هذا كل شيء، شكرًا'] },
    },
  };
  const texts = (lang) => T[L(lang)];
  // A confirmed SERVICE change (Reschedule with new services): the record carries the new services
  // in the four languages (nl), the system-computed length (nm) and end (ne), and the current
  // services (ol). Their names come from the salon's service catalogue, never from the AI.
  const isChange = (rec) => !!(rec && rec.act === 'reschedule' && rec.nl && typeof rec.nl === 'object' && Number(rec.nm) > 0 && rec.ne);
  const clean = (v) => String(v == null ? '' : v).replace(/[{}"<>]/g, '').trim();
  function changeArgs(rec, lang, Z) {
    const l = L(lang);
    const old = rec.ol && typeof rec.ol === 'object' && clean(rec.ol[l] || rec.ol.en) ? '“' + clean(rec.ol[l] || rec.ol.en) + '”' : what(rec, lang);
    return [old, when(rec.os, lang, Z), when(rec.ns, lang, Z), clean(rec.nl[l] || rec.nl.en), Number(rec.nm), clock(zp(rec.ne, Z), l)];
  }
  function ask(rec, lang, Z) {
    const t = texts(lang);
    if (rec.act === 'cancel') return t.askCancel(what(rec, lang), when(rec.os, lang, Z));
    return isChange(rec) ? t.askChange.apply(null, changeArgs(rec, lang, Z)) : t.askMove(what(rec, lang), when(rec.os, lang, Z), when(rec.ns, lang, Z));
  }
  // Result text of a change the server just completed.
  function done(rec, lang, Z) {
    const t = texts(lang);
    if (rec.act === 'cancel') return t.doneCancel(what(rec, lang), when(rec.os, lang, Z));
    return isChange(rec) ? t.doneChange.apply(null, changeArgs(rec, lang, Z)) : t.doneMove(what(rec, lang), when(rec.os, lang, Z), when(rec.ns, lang, Z));
  }
  // "Already done" text, rendered ONLY from the server's structured record of a completed change.
  function already(rec, lang, Z) {
    const t = texts(lang);
    if (rec.act === 'cancel') return t.alreadyCancel(what(rec, lang), when(rec.os, lang, Z));
    return isChange(rec) ? t.alreadyChange.apply(null, changeArgs(rec, lang, Z)) : t.alreadyMove(what(rec, lang), when(rec.os, lang, Z), when(rec.ns, lang, Z));
  }
  // Yes/No buttons: "change" for a service change, otherwise per action.
  const chipKey = (rec) => (isChange(rec) ? 'change' : rec.act);
  // Marker the tools append to CONFIRMATION_REQUIRED results so the main workflow can show
  // the exact pending request without another calendar read (no braces: survives any wrapping).
  const MARK = /\[\[CONFIRM:([A-Za-z0-9%._~!*'()-]+)\]\]/g;
  const mark = (pub) => '[[CONFIRM:' + encodeURIComponent(JSON.stringify(pub)) + ']]';
  function unmark(text) {
    let last = null;
    for (const m of String(text == null ? '' : text).matchAll(MARK)) { try { last = JSON.parse(decodeURIComponent(m[1])); } catch (e) { /* ignore */ } }
    return last;
  }
  // The part of a pending record that may leave the lock object (no identity key).
  const pub = (rec) => (rec ? Object.assign({ id: rec.id, act: rec.act, ev: rec.ev, os: rec.os, oe: rec.oe, ns: rec.ns || null, ne: rec.ne || null, sum: rec.sum || '', svc: rec.svc || '', sl: rec.sl || null, at: rec.at, exp: rec.exp },
    isChange(rec) ? { nl: rec.nl, nm: rec.nm, ol: rec.ol || null } : {}) : null);
  return { classify, normalize, detectLang, isMaghrebi, DZ_LATIN: [...DZ_LATIN], DZ_ARABIC: [...DZ_ARABIC], when, clock, what, texts, ask, done, already, isChange, chipKey, mark, unmark, pub };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { createConfirm };
