// Языки интерфейса: русский, английский, немецкий, сербский (латиница), испанский.
// Выбор хранится на этом устройстве ("lang"); без выбора — язык системы, если он из списка, иначе английский.
// Названия категорий и магазинов — данные из таблицы, их не переводим.
// Подключается первым: t() нужна всем остальным файлам.

var LANGS = [["ru", "Русский"], ["en", "English"], ["de", "Deutsch"], ["sr", "Srpski"], ["es", "Español"]];
// локаль для дат и чисел: en-GB — «25 Nov», день перед месяцем, как привычно в Европе
var LOCALES = { ru: "ru-RU", en: "en-GB", de: "de-DE", sr: "sr-Latn-RS", es: "es-ES" };

function langChoice() { var v = null; try { v = localStorage.getItem("lang"); } catch (e) {} return LOCALES[v] ? v : "auto"; }
function systemLang() {
  var list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]);
  for (var i = 0; i < list.length; i++) {
    var code = String(list[i] || "").toLowerCase().split(/[-_]/)[0];
    if (LOCALES[code]) return code;
  }
  return "en";
}
var LANG = langChoice() === "auto" ? systemLang() : langChoice();
function locale() { return LOCALES[LANG]; }

// Тексты. {имя} — подстановка; для чисел с формами (1 операция / 2 операции / 5 операций) — объект с формами
// по правилам языка: one / few / many / other (русский: one, few, many; сербский: one, few, other; остальные: one, other).
var I18N = {
  "app.title": { ru: "Budget", en: "Budget", de: "Budget", sr: "Budget", es: "Budget" }, // название приложения — одно на всех языках
  "retry": { ru: "Повторить", en: "Retry", de: "Wiederholen", sr: "Ponovi", es: "Reintentar" },
  "save": { ru: "Сохранить", en: "Save", de: "Speichern", sr: "Sačuvaj", es: "Guardar" },
  "delete": { ru: "Удалить", en: "Delete", de: "Löschen", sr: "Obriši", es: "Eliminar" },

  "close": { ru: "Закрыть", en: "Close", de: "Schließen", sr: "Zatvori", es: "Cerrar" },
  "scan.title": { ru: "Сканировать чек", en: "Scan receipt", de: "Beleg scannen", sr: "Skeniraj račun", es: "Escanear recibo" },
  "scan.hint": { ru: "Наведите на QR-код чека или счёта либо сфотографируйте чек целиком", en: "Point at the QR code of the receipt or bill, or take a photo of the whole receipt", de: "Auf den QR-Code des Belegs oder der Rechnung richten oder den ganzen Beleg fotografieren", sr: "Usmerite na QR kod računa ili fotografišite ceo račun", es: "Apunta al código QR del recibo o de la factura, o fotografía el recibo entero" },
  "scan.noCamera": { ru: "Камера здесь недоступна — нажмите кнопку внизу, чтобы сфотографировать чек", en: "The camera isn't available here — tap the button below to take a photo of the receipt", de: "Die Kamera ist hier nicht verfügbar — tippe unten, um den Beleg zu fotografieren", sr: "Kamera ovde nije dostupna — dodirnite dugme ispod da fotografišete račun", es: "La cámara no está disponible aquí: toca el botón de abajo para fotografiar el recibo" },
  "scan.qrHelp": { ru: "QR не ловится? Отодвиньте телефон, чтобы код стал резким (он может быть небольшим в рамке), добавьте света — или сфотографируйте чек кнопкой внизу", en: "QR not caught? Move the phone back until the code is sharp (it can be small in the frame), add light — or take a photo with the button below", de: "QR wird nicht erkannt? Telefon weiter weg halten, bis der Code scharf ist (er darf klein im Rahmen sein), mehr Licht — oder unten den Beleg fotografieren", sr: "QR se ne hvata? Udaljite telefon dok kod ne postane oštar (može biti mali u okviru), dodajte svetla — ili fotografišite račun dugmetom ispod", es: "¿No se lee el QR? Aleja el teléfono hasta que el código se vea nítido (puede quedar pequeño en el marco), añade luz o fotografía el recibo con el botón de abajo" },
  "scan.lookup": { ru: "Узнаю, кому платёж…", en: "Looking up the payee…", de: "Zahlungsempfänger wird ermittelt…", sr: "Tražim primaoca plaćanja…", es: "Buscando el destinatario…" },
  // позиции траты (items.js)
  "items.title": { ru: "Позиции операции", en: "Transaction items", de: "Positionen der Buchung", sr: "Stavke transakcije", es: "Artículos del movimiento" },
  "items.opCat": { ru: "Категория операции", en: "Transaction category", de: "Kategorie der Buchung", sr: "Kategorija transakcije", es: "Categoría del movimiento" },
  "items.category": { ru: "Категория", en: "Category", de: "Kategorie", sr: "Kategorija", es: "Categoría" },
  "items.rest": { ru: "Остальное", en: "Everything else", de: "Rest", sr: "Ostalo", es: "Resto" },
  "items.restManual": { ru: "не разбито по позициям", en: "not split into items", de: "nicht aufgeteilt", sr: "nije raspoređeno po stavkama", es: "sin dividir en artículos" },
  "items.restDiff": { ru: "разница с чеком", en: "difference from the receipt", de: "Differenz zum Beleg", sr: "razlika u odnosu na račun", es: "diferencia con el ticket" },
  "items.restDeleted": { ru: "удалённые из списка позиции", en: "items removed from the list", de: "aus der Liste entfernte Positionen", sr: "stavke uklonjene sa liste", es: "artículos quitados de la lista" },
  "items.addRow": { ru: "Добавить позицию", en: "Add item", de: "Position hinzufügen", sr: "Dodaj stavku", es: "Añadir artículo" },
  "items.emptyText": { ru: "Разбейте операцию на позиции — у каждой может быть своя категория", en: "Split the transaction into items — each can have its own category", de: "Teilen Sie die Buchung in Positionen auf — jede kann eine eigene Kategorie haben", sr: "Podelite transakciju na stavke — svaka može imati svoju kategoriju", es: "Divide el movimiento en artículos: cada uno puede tener su categoría" },
  "items.scanQr": { ru: "Сканировать QR чека", en: "Scan receipt QR", de: "Beleg-QR scannen", sr: "Skeniraj QR računa", es: "Escanear QR del ticket" },
  "items.addManual": { ru: "Добавить вручную", en: "Add manually", de: "Manuell hinzufügen", sr: "Dodaj ručno", es: "Añadir a mano" },
  "items.linkPh": { ru: "Или вставьте ссылку на чек", en: "Or paste the receipt link", de: "Oder Beleg-Link einfügen", sr: "Ili nalepite link računa", es: "O pega el enlace del ticket" },
  "items.notLink": { ru: "Это не ссылка на чек", en: "That's not a receipt link", de: "Das ist kein Beleg-Link", sr: "To nije link računa", es: "No es un enlace de ticket" },
  "items.matchOne": { ru: "Чек от этой операции?", en: "Is this receipt for this transaction?", de: "Gehört der Beleg zu dieser Buchung?", sr: "Da li je račun za ovu transakciju?", es: "¿El ticket es de este movimiento?" },
  "items.matchMany": { ru: "Чек от одной из этих операций?", en: "Is this receipt for one of these?", de: "Gehört der Beleg zu einer dieser Buchungen?", sr: "Da li je račun za jednu od ovih?", es: "¿El ticket es de uno de estos?" },
  "items.matchSub": { ru: "Чек: {when} · {sum} — такая сумма уже есть в истории", en: "Receipt: {when} · {sum} — this amount is already in history", de: "Beleg: {when} · {sum} — der Betrag ist schon im Verlauf", sr: "Račun: {when} · {sum} — taj iznos je već u istoriji", es: "Ticket: {when} · {sum}: este importe ya está en el historial" },
  "items.matchUse": { ru: "Добавить позиции к ней", en: "Add items to it", de: "Positionen hinzufügen", sr: "Dodaj stavke njoj", es: "Añadir artículos a él" },
  "items.matchNew": { ru: "Нет, это новая операция", en: "No, it's a new transaction", de: "Nein, neue Buchung", sr: "Ne, to je nova transakcija", es: "No, es un movimiento nuevo" },
  "form.pasteEmpty": { ru: "Буфер пуст или iOS не дала его прочитать — скопируйте ещё раз", en: "The clipboard is empty or iOS didn't allow reading it — copy again", de: "Zwischenablage leer oder iOS erlaubt kein Lesen — erneut kopieren", sr: "Međuspremnik je prazan ili iOS nije dozvolio čitanje — kopirajte ponovo", es: "El portapapeles está vacío o iOS no permitió leerlo: copia de nuevo" },
  "items.matchDup": { ru: "Этот чек уже добавлен", en: "This receipt is already added", de: "Dieser Beleg ist schon erfasst", sr: "Ovaj račun je već dodat", es: "Este ticket ya está añadido" },
  "items.matchHasThis": { ru: "чек уже добавлен", en: "receipt already added", de: "Beleg schon erfasst", sr: "račun već dodat", es: "ticket ya añadido" },
  "items.matchOpen": { ru: "Открыть операцию", en: "Open the transaction", de: "Buchung öffnen", sr: "Otvori transakciju", es: "Abrir el movimiento" },
  "cat.ofWhole": { ru: "из {sum}", en: "of {sum}", de: "von {sum}", sr: "od {sum}", es: "de {sum}" },
  "form.tapToPaste": { ru: "Коснитесь поля суммы ещё раз — вставлю из буфера", en: "Tap the amount field again to paste", de: "Tippen Sie erneut auf das Betragsfeld zum Einfügen", sr: "Dodirnite polje iznosa ponovo da nalepite", es: "Toca otra vez el importe para pegar" },
  "scan.paste": { ru: "Вставить чек из буфера", en: "Paste receipt from clipboard", de: "Beleg aus Zwischenablage einfügen", sr: "Nalepi račun iz međuspremnika", es: "Pegar ticket del portapapeles" },
  "scan.pasteNone": { ru: "В буфере нет картинки или ссылки на чек — скопируйте чек в приложении магазина", en: "No receipt image or link in the clipboard — copy the receipt in the store app", de: "Kein Belegbild oder -link in der Zwischenablage — Beleg in der Shop-App kopieren", sr: "U međuspremniku nema slike ili linka računa — kopirajte račun u aplikaciji prodavnice", es: "No hay imagen ni enlace del ticket en el portapapeles: cópialo en la app de la tienda" },
  "items.pasteNone": { ru: "Скопируйте ссылку на чек и нажмите ещё раз", en: "Copy the receipt link and tap again", de: "Kopieren Sie den Beleg-Link und tippen Sie erneut", sr: "Kopirajte link računa i dodirnite ponovo", es: "Copia el enlace del ticket y toca de nuevo" },
  "items.linkOpening": { ru: "Открываю чек…", en: "Opening the receipt…", de: "Beleg wird geöffnet…", sr: "Otvaram račun…", es: "Abriendo el ticket…" },
  "items.linkFail": { ru: "В документе по ссылке не нашёлся чек Налоговой", en: "No fiscal receipt found at that link", de: "Unter dem Link wurde kein Fiskalbeleg gefunden", sr: "Na tom linku nije pronađen fiskalni račun", es: "No se encontró un ticket fiscal en ese enlace" },
  "items.loading": { ru: "Загружаю позиции чека…", en: "Loading receipt items…", de: "Positionen werden geladen…", sr: "Učitavam stavke računa…", es: "Cargando artículos del ticket…" },
  "items.failTitle": { ru: "Не удалось загрузить позиции чека", en: "Couldn't load the receipt items", de: "Positionen konnten nicht geladen werden", sr: "Stavke računa nisu učitane", es: "No se pudieron cargar los artículos" },
  "items.failText": { ru: "Нет связи или сайт Налоговой не ответил. Можно повторить или добавить позиции вручную.", en: "No connection or the tax office site didn't respond. Retry or add items manually.", de: "Keine Verbindung oder die Seite der Steuerverwaltung antwortet nicht. Erneut versuchen oder manuell hinzufügen.", sr: "Nema veze ili sajt Poreske uprave nije odgovorio. Pokušajte ponovo ili dodajte stavke ručno.", es: "Sin conexión o la web de Hacienda no respondió. Reintenta o añade artículos a mano." },
  "items.failBar": { ru: "Позиции чека не загрузились", en: "Receipt items didn't load", de: "Positionen nicht geladen", sr: "Stavke računa nisu učitane", es: "No se cargaron los artículos" },
  "items.over": { ru: "Позиции больше операции на {sum}", en: "Items exceed the transaction by {sum}", de: "Positionen übersteigen die Buchung um {sum}", sr: "Stavke su veće od transakcije za {sum}", es: "Los artículos superan el movimiento en {sum}" },
  "items.makeOver": { ru: "Сделать сумму {sum}", en: "Make it {sum}", de: "Auf {sum} setzen", sr: "Postavi iznos {sum}", es: "Poner {sum}" },
  "items.overSave": { ru: "Позиции больше суммы операции — поправьте позиции или сумму", en: "Items exceed the transaction amount — fix the items or the amount", de: "Positionen übersteigen den Betrag — Positionen oder Betrag korrigieren", sr: "Stavke su veće od iznosa — ispravite stavke ili iznos", es: "Los artículos superan el importe: corrige los artículos o el importe" },
  "items.opHas": { ru: "У операции {sum}", en: "Transaction: {sum}", de: "Buchung: {sum}", sr: "Transakcija: {sum}", es: "Movimiento: {sum}" },
  "items.takeTotal": { ru: "Взять сумму чека {sum}", en: "Use receipt total {sum}", de: "Belegsumme {sum} nehmen", sr: "Uzmi iznos računa {sum}", es: "Usar total del ticket {sum}" },
  "items.asOp": { ru: "Как у операции · {cat}", en: "Same as transaction · {cat}", de: "Wie die Buchung · {cat}", sr: "Kao transakcija · {cat}", es: "Como el movimiento · {cat}" },
  "items.google": { ru: "Найти в Google", en: "Search Google", de: "Bei Google suchen", sr: "Traži na Google-u", es: "Buscar en Google" },
  "items.openReceipt": { ru: "Открыть чек", en: "Open receipt", de: "Beleg öffnen", sr: "Otvori račun", es: "Abrir recibo" },
  "items.item": { ru: "Позиция", en: "Item", de: "Position", sr: "Stavka", es: "Artículo" },
  "items.newItem": { ru: "Новая позиция", en: "New item", de: "Neue Position", sr: "Nova stavka", es: "Nuevo artículo" },
  "items.name": { ru: "Название", en: "Name", de: "Name", sr: "Naziv", es: "Nombre" },
  "items.sum": { ru: "Сумма, {cur}", en: "Amount, {cur}", de: "Betrag, {cur}", sr: "Iznos, {cur}", es: "Importe, {cur}" },
  "items.addBtn": { ru: "Добавить", en: "Add", de: "Hinzufügen", sr: "Dodaj", es: "Añadir" },
  "items.needName": { ru: "Введите название", en: "Enter a name", de: "Namen eingeben", sr: "Unesite naziv", es: "Escribe un nombre" },
  "items.needSum": { ru: "Введите сумму", en: "Enter an amount", de: "Betrag eingeben", sr: "Unesite iznos", es: "Escribe un importe" },
  "items.deleted": { ru: "Позиция удалена", en: "Item removed", de: "Position entfernt", sr: "Stavka uklonjena", es: "Artículo quitado" },
  "items.others": { ru: "Остальные категории", en: "Other categories", de: "Weitere Kategorien", sr: "Ostale kategorije", es: "Otras categorías" },
  "items.photoNone": { ru: "Не нашёл позиций на фото — переснимите ровнее или добавьте вручную", en: "Couldn't find items in the photo — retake it straighter or add them manually", de: "Keine Positionen auf dem Foto gefunden — gerader fotografieren oder selbst hinzufügen", sr: "Nisam našao stavke na fotografiji — fotografišite ravnije ili ih dodajte ručno", es: "No encontré artículos en la foto: vuelve a fotografiarla más recta o añádelos a mano" },
  "items.needQr": { ru: "Нужен QR фискального чека", en: "A fiscal receipt QR is needed", de: "Ein Fiskalbeleg-QR wird benötigt", sr: "Potreban je QR fiskalnog računa", es: "Hace falta el QR del ticket fiscal" },
  "items.replaceTitle": { ru: "Заменить позиции чеком?", en: "Replace items with the receipt?", de: "Positionen durch den Beleg ersetzen?", sr: "Zameniti stavke računom?", es: "¿Reemplazar los artículos por el ticket?" },
  "items.replaceText": { ru: "{old}. Вместо них будут {now} — проверьте их категории.", en: "{old}. Instead there will be {now} — check their categories.", de: "{old}. Stattdessen: {now} — prüfen Sie die Kategorien.", sr: "{old}. Umesto njih biće {now} — proverite kategorije.", es: "{old}. En su lugar habrá {now}: revisa sus categorías." },
  "items.replace": { ru: "Заменить", en: "Replace", de: "Ersetzen", sr: "Zameni", es: "Reemplazar" },
  "items.addAria": { ru: "Добавить позиции чека", en: "Add receipt items", de: "Belegpositionen hinzufügen", sr: "Dodaj stavke računa", es: "Añadir artículos del ticket" },
  "items.kg": { ru: "кг", en: "kg", de: "kg", sr: "kg", es: "kg" },
  "items.count": { ru: {"one": "{n} позиция", "few": "{n} позиции", "many": "{n} позиций", "other": "{n} позиции"}, en: {"one": "{n} item", "other": "{n} items"}, de: {"one": "{n} Position", "other": "{n} Positionen"}, sr: {"one": "{n} stavka", "few": "{n} stavke", "other": "{n} stavki"}, es: {"one": "{n} artículo", "other": "{n} artículos"} },
  "items.nManual": { ru: {"one": "{n} позиция, добавленная вручную, удалится", "few": "{n} позиции, добавленные вручную, удалятся", "many": "{n} позиций, добавленных вручную, удалятся", "other": "{n} позиции, добавленные вручную, удалятся"}, en: {"one": "{n} manually added item will be removed", "other": "{n} manually added items will be removed"}, de: {"one": "{n} manuell hinzugefügte Position wird entfernt", "other": "{n} manuell hinzugefügte Positionen werden entfernt"}, sr: {"one": "{n} ručno dodata stavka biće uklonjena", "few": "{n} ručno dodate stavke biće uklonjene", "other": "{n} ručno dodatih stavki biće uklonjeno"}, es: {"one": "Se quitará {n} artículo añadido a mano", "other": "Se quitarán {n} artículos añadidos a mano"} },
  "items.nReceipt": { ru: {"one": "{n} позиция из чека", "few": "{n} позиции из чека", "many": "{n} позиций из чека", "other": "{n} позиции из чека"}, en: {"one": "{n} item from receipt", "other": "{n} items from receipt"}, de: {"one": "{n} Position aus Beleg", "other": "{n} Positionen aus Beleg"}, sr: {"one": "{n} stavka sa računa", "few": "{n} stavke sa računa", "other": "{n} stavki sa računa"}, es: {"one": "{n} artículo del ticket", "other": "{n} artículos del ticket"} },
  "scan.reading": { ru: "Читаю чек…", en: "Reading the receipt…", de: "Beleg wird gelesen…", sr: "Čitam račun…", es: "Leyendo el recibo…" },
  "scan.pick": { ru: "Выбрать фото", en: "Choose a photo", de: "Foto auswählen", sr: "Izaberi fotografiju", es: "Elegir foto" },
  "scan.shot": { ru: "Сфотографировать чек", en: "Take a photo of the receipt", de: "Beleg fotografieren", sr: "Fotografiši račun", es: "Fotografiar el recibo" },
  "scan.torch": { ru: "Фонарик", en: "Flashlight", de: "Taschenlampe", sr: "Lampa", es: "Linterna" },
  "scan.noAmount": { ru: "Не нашёл сумму на фото — переснимите чек ровнее или введите сумму вручную", en: "Couldn't find the total in the photo — retake it straighter or enter the amount manually", de: "Keine Summe auf dem Foto gefunden — gerader fotografieren oder Betrag selbst eingeben", sr: "Nisam našao iznos na fotografiji — fotografišite račun ravnije ili unesite iznos ručno", es: "No encontré el total en la foto: vuelve a fotografiarlo más recto o introduce el importe a mano" },
  "scan.photoFailed": { ru: "Не удалось открыть фото", en: "Couldn't open the photo", de: "Foto konnte nicht geöffnet werden", sr: "Fotografija nije mogla da se otvori", es: "No se pudo abrir la foto" },
  "scan.needNet": { ru: "Для первого распознавания фото нужна связь — телефон скачает данные (около 7 МБ). QR-код фискального чека работает и без неё", en: "The first photo scan needs a connection — the phone will download about 7 MB. A fiscal receipt QR code works without one", de: "Die erste Fotoerkennung braucht eine Verbindung — das Telefon lädt etwa 7 MB. Der QR-Code eines Fiskalbelegs geht auch ohne", sr: "Za prvo prepoznavanje fotografije potrebna je veza — telefon će preuzeti oko 7 MB. QR kod fiskalnog računa radi i bez nje", es: "El primer reconocimiento de foto necesita conexión: el teléfono descargará unos 7 MB. El código QR de un recibo fiscal funciona sin ella" },
  "scan.preparing": { ru: "Готовлю распознавание…", en: "Getting text recognition ready…", de: "Texterkennung wird vorbereitet…", sr: "Pripremam prepoznavanje…", es: "Preparando el reconocimiento…" },
  "scan.ocrFailed": { ru: "Не удалось распознать фото — попробуйте ещё раз или введите сумму вручную", en: "Couldn't read the photo — try again or enter the amount manually", de: "Foto konnte nicht gelesen werden — erneut versuchen oder Betrag selbst eingeben", sr: "Fotografija nije prepoznata — pokušajte ponovo ili unesite iznos ručno", es: "No se pudo leer la foto: inténtalo de nuevo o introduce el importe a mano" },
  "form.curPick": { ru: "Валюта", en: "Currency", de: "Währung", sr: "Valuta", es: "Moneda" },
  "form.pickCurrency": { ru: "Выберите валюту", en: "Choose a currency", de: "Währung wählen", sr: "Izaberite valutu", es: "Elige la moneda" },
  "err.receipt_not_found": { ru: "Чек не найден на сайте Налоговой", en: "The receipt wasn't found on the Tax Administration website", de: "Beleg auf der Website der Steuerverwaltung nicht gefunden", sr: "Račun nije pronađen na sajtu Poreske uprave", es: "No se encontró el recibo en la web de la Administración Tributaria" },
  "net.title": { ru: "Нет связи", en: "No connection", de: "Keine Verbindung", sr: "Nema veze", es: "Sin conexión" },
  "net.savedOnPhone": { ru: "Операции сохранятся на телефоне", en: "Transactions will be kept on the phone", de: "Buchungen bleiben auf dem Telefon", sr: "Transakcije ostaju na telefonu", es: "Los movimientos se guardan en el teléfono" },
  "net.pending": {
    ru: { one: "{n} операция ждёт отправки", few: "{n} операции ждут отправки", many: "{n} операций ждут отправки" },
    en: { one: "{n} transaction waiting to be sent", other: "{n} transactions waiting to be sent" },
    de: { one: "{n} Buchung wartet auf Versand", other: "{n} Buchungen warten auf Versand" },
    sr: { one: "{n} transakcija čeka slanje", few: "{n} transakcije čekaju slanje", other: "{n} transakcija čeka slanje" },
    es: { one: "{n} movimiento pendiente de envío", other: "{n} movimientos pendientes de envío" } },

  "form.deskHint": { ru: "Наберите сумму на клавиатуре: «+» — доход, «−» — расход, Enter — готово", en: "Type the amount on your keyboard: “+” for income, “−” for expense, Enter when done", de: "Betrag über die Tastatur eingeben: „+“ für Einnahme, „−“ für Ausgabe, Enter zum Abschließen", sr: "Ukucajte iznos na tastaturi: „+“ prihod, „−“ trošak, Enter — gotovo", es: "Escribe el importe con el teclado: «+» ingreso, «−» gasto, Enter para terminar" },
  "exp.title": { ru: "Выгрузка", en: "Export", de: "Export", sr: "Izvoz", es: "Exportar" },
  "exp.cancel": { ru: "Отмена", en: "Cancel", de: "Abbrechen", sr: "Otkaži", es: "Cancelar" },
  "exp.count": {
    ru: { one: "{n} операция", few: "{n} операции", many: "{n} операций", other: "{n} операции" },
    en: { one: "{n} transaction", other: "{n} transactions" },
    de: { one: "{n} Buchung", other: "{n} Buchungen" },
    sr: { one: "{n} transakcija", few: "{n} transakcije", other: "{n} transakcija" },
    es: { one: "{n} movimiento", other: "{n} movimientos" } },
  "exp.pdf": { ru: "Отчёт PDF", en: "PDF report", de: "PDF-Bericht", sr: "PDF izveštaj", es: "Informe PDF" },
  "exp.pdfSub": { ru: "Итоги, категории, метки и операции", en: "Totals, categories, labels and transactions", de: "Summen, Kategorien, Markierungen und Buchungen", sr: "Ukupno, kategorije, oznake i transakcije", es: "Totales, categorías, etiquetas y movimientos" },
  "exp.csvSub": { ru: "Все операции — для таблиц и других приложений", en: "All transactions — for spreadsheets and other apps", de: "Alle Buchungen — für Tabellen und andere Apps", sr: "Sve transakcije — za tabele i druge aplikacije", es: "Todos los movimientos — para hojas de cálculo y otras apps" },
  "exp.preparing": { ru: "Готовлю…", en: "Preparing…", de: "Wird erstellt…", sr: "Pripremam…", es: "Preparando…" },
  "exp.empty": { ru: "За этот промежуток операций нет", en: "No transactions in this period", de: "Keine Buchungen in diesem Zeitraum", sr: "Nema transakcija u ovom periodu", es: "No hay movimientos en este periodo" },
  "exp.net": { ru: "Нет связи — коснитесь, чтобы повторить", en: "No connection — tap to retry", de: "Keine Verbindung — zum Wiederholen tippen", sr: "Nema veze — dodirnite da pokušate ponovo", es: "Sin conexión — toca para reintentar" },
  "exp.failed": { ru: "Не получилось ({msg}) — коснитесь, чтобы повторить", en: "Failed ({msg}) — tap to retry", de: "Fehlgeschlagen ({msg}) — zum Wiederholen tippen", sr: "Nije uspelo ({msg}) — dodirnite da pokušate ponovo", es: "Error ({msg}) — toca para reintentar" },
  "exp.report": { ru: "отчёт", en: "report", de: "Bericht", sr: "izveštaj", es: "informe" },
  "exp.generated": { ru: "Сформирован {d}", en: "Generated {d}", de: "Erstellt am {d}", sr: "Napravljeno {d}", es: "Generado el {d}" },
  "exp.eurNote": { ru: "суммы в EUR — по курсу дня операции", en: "EUR amounts at the rate of the transaction day", de: "EUR-Beträge zum Kurs des Buchungstags", sr: "iznosi u EUR po kursu na dan transakcije", es: "importes en EUR al cambio del día del movimiento" },
  "exp.ops": { ru: "Операции", en: "Transactions", de: "Buchungen", sr: "Transakcije", es: "Movimientos" },
  "exp.opsTooMany": { ru: "Операций больше {n} — полный список есть в выгрузке CSV", en: "More than {n} transactions — the full list is in the CSV export", de: "Mehr als {n} Buchungen — die vollständige Liste steht im CSV-Export", sr: "Više od {n} transakcija — pun spisak je u CSV izvozu", es: "Más de {n} movimientos — la lista completa está en la exportación CSV" },
  "exp.colDate": { ru: "Дата", en: "Date", de: "Datum", sr: "Datum", es: "Fecha" },
  "exp.colTime": { ru: "Время", en: "Time", de: "Uhrzeit", sr: "Vreme", es: "Hora" },
  "exp.colCat": { ru: "Категория", en: "Category", de: "Kategorie", sr: "Kategorija", es: "Categoría" },
  "exp.colAmount": { ru: "Сумма", en: "Amount", de: "Betrag", sr: "Iznos", es: "Importe" },
  "exp.colCur": { ru: "Валюта", en: "Currency", de: "Währung", sr: "Valuta", es: "Moneda" },
  "exp.colEur": { ru: "Сумма EUR", en: "Amount EUR", de: "Betrag EUR", sr: "Iznos EUR", es: "Importe EUR" },
  "exp.colMerchant": { ru: "Магазин", en: "Merchant", de: "Händler", sr: "Prodavac", es: "Comercio" },
  "exp.colLabel": { ru: "Метка", en: "Label", de: "Markierung", sr: "Oznaka", es: "Etiqueta" },
  "exp.colSum": { ru: "Сумма", en: "Amount", de: "Betrag", sr: "Iznos", es: "Importe" },
  "exp.colShare": { ru: "Доля", en: "Share", de: "Anteil", sr: "Udeo", es: "Parte" },
  "exp.colCount": { ru: "Операций", en: "Count", de: "Anzahl", sr: "Broj", es: "Cantidad" },
  "settings.title": { ru: "Настройки", en: "Settings", de: "Einstellungen", sr: "Podešavanja", es: "Ajustes" },
  "hist.restored": { ru: "Возвращено", en: "Restored", de: "Wiederhergestellt", sr: "Vraćeno", es: "Restaurado" },
  "undo": { ru: "Отменить", en: "Undo", de: "Rückgängig", sr: "Poništi", es: "Deshacer" },
  "edit.title": { ru: "Изменение", en: "Edit", de: "Bearbeiten", sr: "Izmena", es: "Editar" },
  "edit.whenAria": { ru: "Дата и время операции", en: "Transaction date and time", de: "Datum und Uhrzeit der Buchung", sr: "Datum i vreme transakcije", es: "Fecha y hora del movimiento" },

  "form.signAria": { ru: "Сменить знак", en: "Change sign", de: "Vorzeichen ändern", sr: "Promeni znak", es: "Cambiar signo" },
  "lbl.aria": { ru: "Метка", en: "Label", de: "Markierung", sr: "Oznaka", es: "Etiqueta" },
  "lbl.ariaSet": { ru: "Метка: {name}", en: "Label: {name}", de: "Markierung: {name}", sr: "Oznaka: {name}", es: "Etiqueta: {name}" },
  "lbl.title": { ru: "Метка", en: "Label", de: "Markierung", sr: "Oznaka", es: "Etiqueta" },
  "lbl.placeholder": { ru: "Название или событие", en: "Name or event", de: "Name oder Ereignis", sr: "Naziv ili događaj", es: "Nombre o evento" },
  "lbl.recent": { ru: "Недавние", en: "Recent", de: "Zuletzt", sr: "Nedavne", es: "Recientes" },
  "lbl.count": { ru: "{n} опер.", en: "{n} ops", de: "{n} Buch.", sr: "{n} trans.", es: "{n} oper." },
  "lbl.rename": { ru: "Переименовать метку", en: "Rename label", de: "Markierung umbenennen", sr: "Preimenuj oznaku", es: "Renombrar etiqueta" },
  "lbl.renameTitle": { ru: "Новое название", en: "New name", de: "Neuer Name", sr: "Novi naziv", es: "Nuevo nombre" },
  "lbl.renamed": { ru: "Переименовано операций: {n}", en: "Renamed in {n} operations", de: "Umbenannt in {n} Buchungen", sr: "Preimenovano transakcija: {n}", es: "Renombrada en {n} operaciones" },
  "stats.labels": { ru: "Метки", en: "Labels", de: "Markierungen", sr: "Oznake", es: "Etiquetas" },
  "kbd.done": { ru: "Готово", en: "Done", de: "Fertig", sr: "Gotovo", es: "Listo" },
  "kbd.del": { ru: "Стереть", en: "Delete", de: "Löschen", sr: "Obriši", es: "Borrar" },
  "kbd.dec": { ru: "Запятая", en: "Decimal point", de: "Komma", sr: "Zarez", es: "Coma decimal" },
  "form.clearAria": { ru: "Стереть сумму", en: "Clear amount", de: "Betrag löschen", sr: "Obriši iznos", es: "Borrar importe" },
  "form.curAria": { ru: "Валюта", en: "Currency", de: "Währung", sr: "Valuta", es: "Moneda" },
  "form.curPanelAria": { ru: "Выбор валюты", en: "Choose currency", de: "Währung wählen", sr: "Izbor valute", es: "Elegir moneda" },
  "form.themeAria": { ru: "Тёмная тема", en: "Dark theme", de: "Dunkles Design", sr: "Tamna tema", es: "Tema oscuro" },
  "form.enterAmount": { ru: "Введите сумму", en: "Enter an amount", de: "Betrag eingeben", sr: "Unesite iznos", es: "Introduce un importe" },
  "form.pickCategory": { ru: "Выберите категорию", en: "Choose a category", de: "Kategorie wählen", sr: "Izaberite kategoriju", es: "Elige una categoría" },
  "form.done": { ru: "Сохранено", en: "Saved", de: "Gespeichert", sr: "Sačuvano", es: "Guardado" },
  "form.saved": { ru: "Сохранено: {amount} · {cat}", en: "Saved: {amount} · {cat}", de: "Gespeichert: {amount} · {cat}", sr: "Sačuvano: {amount} · {cat}", es: "Guardado: {amount} · {cat}" },
  "form.savedOffline": { ru: "Нет связи — сохранено на телефоне, отправится позже", en: "No connection — saved on the phone, will be sent later", de: "Keine Verbindung — auf dem Telefon gespeichert, wird später gesendet", sr: "Nema veze — sačuvano na telefonu, biće poslato kasnije", es: "Sin conexión — guardado en el teléfono, se enviará más tarde" },
  "form.pasteNoAmount": { ru: "В тексте нет суммы с валютой — введите вручную", en: "No amount with a currency in the text — enter it manually", de: "Kein Betrag mit Währung im Text — bitte manuell eingeben", sr: "U tekstu nema iznosa sa valutom — unesite ručno", es: "No hay un importe con moneda en el texto — introdúcelo a mano" },
  "form.smsFailText": { ru: "Не получилось разобрать сообщение — введите сумму вручную: «{text}»", en: "Couldn't read the message — enter the amount manually: “{text}”", de: "Nachricht nicht erkannt — Betrag manuell eingeben: „{text}“", sr: "Poruka nije prepoznata — unesite iznos ručno: „{text}“", es: "No se pudo leer el mensaje — introduce el importe a mano: «{text}»" },
  "form.copy": { ru: "Копировать", en: "Copy", de: "Kopieren", sr: "Kopiraj", es: "Copiar" },
  "form.copied": { ru: "Текст сообщения скопирован", en: "Message text copied", de: "Nachrichtentext kopiert", sr: "Tekst poruke je kopiran", es: "Texto del mensaje copiado" },
  "form.smsFail": { ru: "Не получилось разобрать сообщение банка — введите сумму вручную", en: "Couldn't read the bank message — enter the amount manually", de: "Bankmitteilung nicht erkannt — Betrag bitte manuell eingeben", sr: "Poruka banke nije prepoznata — unesite iznos ručno", es: "No se pudo leer el mensaje del banco — introduce el importe a mano" },
  // очередь операций от шортката: номер на «Сохранить» («Сохранить · 1 из 3») и кнопка «Пропустить»
  "op.later": { ru: "Позже", en: "Later", de: "Später", sr: "Kasnije", es: "Más tarde" },
  "op.postponed": { ru: "Отложено — вернётся в конце", en: "Postponed — it will come back at the end", de: "Zurückgestellt — kommt am Ende wieder", sr: "Odloženo — vratiće se na kraju", es: "Pospuesto — volverá al final" },
  "op.dropped": { ru: "Удалено: {name}", en: "Deleted: {name}", de: "Gelöscht: {name}", sr: "Obrisano: {name}", es: "Eliminado: {name}" },
  "op.droppedNone": { ru: "Сообщение удалено", en: "Message deleted", de: "Nachricht gelöscht", sr: "Poruka obrisana", es: "Mensaje eliminado" },
  "op.badge": { ru: "Операции из сообщений банка: {n}. Нажмите, чтобы разобрать", en: "Bank messages to process: {n}. Tap to go through them", de: "Bankmitteilungen zu bearbeiten: {n}. Tippen zum Durchgehen", sr: "Poruke banke za obradu: {n}. Dodirnite da ih prođete", es: "Mensajes del banco por procesar: {n}. Toca para revisarlos" },
  "op.badgeStop": { ru: "Выйти из разбора операций — к пустой форме", en: "Stop going through bank messages — back to an empty form", de: "Durchgehen beenden — zurück zum leeren Formular", sr: "Prekini obradu — nazad na prazan obrazac", es: "Dejar de revisar — volver al formulario vacío" },
  "form.loadWhenOnline": { ru: "Загрузится, когда будет связь", en: "Will load when you're online", de: "Wird geladen, sobald eine Verbindung besteht", sr: "Učitaće se kada bude veze", es: "Se cargará cuando haya conexión" },
  "form.dictLoading": { ru: "Справочники ещё загружаются — попробуйте через пару секунд", en: "Lists are still loading — try again in a few seconds", de: "Listen werden noch geladen — in ein paar Sekunden erneut versuchen", sr: "Liste se još učitavaju — pokušajte za par sekundi", es: "Las listas aún se están cargando — inténtalo en unos segundos" },
  "form.noNetEdit": { ru: "Нет связи — изменить можно, когда появится связь", en: "No connection — you can edit once you're back online", de: "Keine Verbindung — Bearbeiten ist möglich, sobald eine Verbindung besteht", sr: "Nema veze — izmena je moguća kada se veza vrati", es: "Sin conexión — podrás editar cuando vuelva la conexión" },
  "form.noNetDelete": { ru: "Нет связи — удалить можно, когда появится связь", en: "No connection — you can delete once you're back online", de: "Keine Verbindung — Löschen ist möglich, sobald eine Verbindung besteht", sr: "Nema veze — brisanje je moguće kada se veza vrati", es: "Sin conexión — podrás eliminar cuando vuelva la conexión" },
  "form.noNetEditLost": { ru: "Связь пропала — изменение не сохранилось", en: "Connection lost — the change wasn't saved", de: "Verbindung verloren — Änderung nicht gespeichert", sr: "Veza je prekinuta — izmena nije sačuvana", es: "Se perdió la conexión — el cambio no se guardó" },
  "form.editUnknown": { ru: "Сервер не ответил — проверяю, сохранилось ли изменение", en: "The server didn't respond — checking whether the change was saved", de: "Der Server antwortet nicht — prüfe, ob die Änderung gespeichert wurde", sr: "Server ne odgovara — proveravam da li je izmena sačuvana", es: "El servidor no respondió — comprobando si se guardó el cambio" },
  "form.editCheckFailed": { ru: "Не удалось проверить изменение — откройте историю позже", en: "Couldn't check the change — open the history later", de: "Änderung konnte nicht geprüft werden — Verlauf später öffnen", sr: "Izmena nije mogla da se proveri — otvorite istoriju kasnije", es: "No se pudo comprobar el cambio — abre el historial más tarde" },
  "hist.deleteUnknown": { ru: "Сервер не ответил — проверяю, удалилась ли операция", en: "The server didn't respond — checking whether the transaction was deleted", de: "Der Server antwortet nicht — prüfe, ob die Buchung gelöscht wurde", sr: "Server ne odgovara — proveravam da li je transakcija obrisana", es: "El servidor no respondió — comprobando si se eliminó el movimiento" },
  "form.editFailed": { ru: "Изменение не сохранилось: {msg}", en: "The change wasn't saved: {msg}", de: "Änderung nicht gespeichert: {msg}", sr: "Izmena nije sačuvana: {msg}", es: "El cambio no se guardó: {msg}" },

  "nav.history": { ru: "История", en: "History", de: "Verlauf", sr: "Istorija", es: "Historial" },
  "seg.ops": { ru: "Операции", en: "Transactions", de: "Buchungen", sr: "Transakcije", es: "Movimientos" },
  "seg.stats": { ru: "Статистика", en: "Statistics", de: "Statistik", sr: "Statistika", es: "Estadísticas" },

  "hist.today": { ru: "Сегодня", en: "Today", de: "Heute", sr: "Danas", es: "Hoy" },
  "hist.yesterday": { ru: "Вчера", en: "Yesterday", de: "Gestern", sr: "Juče", es: "Ayer" },
  "hist.noDate": { ru: "Без даты", en: "No date", de: "Ohne Datum", sr: "Bez datuma", es: "Sin fecha" },
  "hist.noCategory": { ru: "Без категории", en: "No category", de: "Ohne Kategorie", sr: "Bez kategorije", es: "Sin categoría" },
  "hist.empty": { ru: "Пока пусто", en: "Nothing here yet", de: "Noch keine Einträge", sr: "Još ništa nema", es: "Aún no hay nada" },
  "hist.waiting": { ru: "Ждут отправки", en: "Waiting to be sent", de: "Warten auf Versand", sr: "Čekaju slanje", es: "Pendientes de envío" },
  "hist.olderFailed": { ru: "Старые операции не загрузились", en: "Older transactions didn't load", de: "Ältere Buchungen nicht geladen", sr: "Starije transakcije se nisu učitale", es: "No se cargaron los movimientos anteriores" },
  "hist.allLoaded": { ru: "Это все операции", en: "That's all transactions", de: "Das sind alle Buchungen", sr: "To su sve transakcije", es: "No hay más movimientos" },
  "hist.olderWaitNet": { ru: "Старые операции загрузятся, когда будет связь", en: "Older transactions will load when you're online", de: "Ältere Buchungen werden geladen, sobald eine Verbindung besteht", sr: "Starije transakcije će se učitati kada bude veze", es: "Los movimientos anteriores se cargarán cuando haya conexión" },
  "hist.deleted": { ru: "Удалено: {amount}", en: "Deleted: {amount}", de: "Gelöscht: {amount}", sr: "Obrisano: {amount}", es: "Eliminado: {amount}" },
  // подписи под операциями в истории (со строчной буквы) и уведомления по нажатию на трату из очереди
  "st.sending": { ru: "отправляется…", en: "sending…", de: "wird gesendet…", sr: "šalje se…", es: "enviando…" },
  "st.queued": { ru: "в очереди на отправку", en: "queued for sending", de: "in der Warteschlange", sr: "u redu za slanje", es: "en cola de envío" },
  "st.waitNet": { ru: "ждёт связи", en: "waiting for connection", de: "wartet auf Verbindung", sr: "čeka vezu", es: "esperando conexión" },
  "st.saving": { ru: "сохраняется…", en: "saving…", de: "wird gespeichert…", sr: "čuva se…", es: "guardando…" },
  "st.failed": { ru: "не записалась: {msg}", en: "not saved: {msg}", de: "nicht gespeichert: {msg}", sr: "nije upisana: {msg}", es: "no se guardó: {msg}" },
  "q.sending": { ru: "Отправляется…", en: "Sending…", de: "Wird gesendet…", sr: "Šalje se…", es: "Enviando…" },
  "q.queued": { ru: "В очереди на отправку", en: "Queued for sending", de: "In der Warteschlange", sr: "U redu za slanje", es: "En cola de envío" },
  "q.waitNet": { ru: "Отправится, когда будет связь", en: "Will be sent when you're online", de: "Wird gesendet, sobald eine Verbindung besteht", sr: "Biće poslato kada bude veze", es: "Se enviará cuando haya conexión" },
  "q.sent": {
    ru: { one: "Отправлено с телефона: {n} операция", few: "Отправлено с телефона: {n} операции", many: "Отправлено с телефона: {n} операций" },
    en: { one: "Sent from the phone: {n} transaction", other: "Sent from the phone: {n} transactions" },
    de: { one: "Vom Telefon gesendet: {n} Buchung", other: "Vom Telefon gesendet: {n} Buchungen" },
    sr: { one: "Poslato sa telefona: {n} transakcija", few: "Poslato sa telefona: {n} transakcije", other: "Poslato sa telefona: {n} transakcija" },
    es: { one: "Enviado desde el teléfono: {n} movimiento", other: "Enviados desde el teléfono: {n} movimientos" } },
  "q.addFailedOne": { ru: "Операция не записалась: {msg}", en: "The transaction wasn't saved: {msg}", de: "Buchung nicht gespeichert: {msg}", sr: "Transakcija nije upisana: {msg}", es: "El movimiento no se guardó: {msg}" },
  "q.addFailedMany": { ru: "Не записались операции: {n} — {msg}", en: "{n} transactions weren't saved — {msg}", de: "{n} Buchungen nicht gespeichert — {msg}", sr: "Nije upisano transakcija: {n} — {msg}", es: "No se guardaron {n} movimientos — {msg}" },
  "q.sendFailed": { ru: "Не отправилось: {msg}. Операции остались на телефоне", en: "Not sent: {msg}. The transactions are still on the phone", de: "Nicht gesendet: {msg}. Die Buchungen bleiben auf dem Telefon", sr: "Nije poslato: {msg}. Transakcije su ostale na telefonu", es: "No se envió: {msg}. Los movimientos siguen en el teléfono" },
  "q.cancelFailed": { ru: "Не удалось удалить на сервере: {msg}", en: "Couldn't delete on the server: {msg}", de: "Löschen auf dem Server fehlgeschlagen: {msg}", sr: "Brisanje na serveru nije uspelo: {msg}", es: "No se pudo eliminar en el servidor: {msg}" },

  // статистика; кнопки вида промежутка — короткие: на iPhone mini их четыре в одной строке
  "kind.m": { ru: "Месяц", en: "Month", de: "Monat", sr: "Mesec", es: "Mes" },
  "kind.y": { ru: "Год", en: "Year", de: "Jahr", sr: "Godina", es: "Año" },
  "kind.c": { ru: "Даты", en: "Dates", de: "Zeitraum", sr: "Datumi", es: "Fechas" },
  "stats.prevAria": { ru: "Раньше", en: "Earlier", de: "Früher", sr: "Ranije", es: "Anterior" },
  "stats.nextAria": { ru: "Позже", en: "Later", de: "Später", sr: "Kasnije", es: "Siguiente" },
  "stats.from": { ru: "С", en: "From", de: "Von", sr: "Od", es: "Desde" },
  "stats.to": { ru: "По", en: "To", de: "Bis", sr: "Do", es: "Hasta" },
  "stats.datesInvalid": { ru: "Выберите даты: «С» не позже «По»", en: "Choose dates: “From” no later than “To”", de: "Zeitraum wählen: „Von“ nicht nach „Bis“", sr: "Izaberite datume: „Od“ ne posle „Do“", es: "Elige fechas: «Desde» no posterior a «Hasta»" },
  "stats.waitNet": { ru: "Статистика загрузится, когда будет связь", en: "Statistics will load when you're online", de: "Statistik wird geladen, sobald eine Verbindung besteht", sr: "Statistika će se učitati kada bude veze", es: "Las estadísticas se cargarán cuando haya conexión" },
  "stats.syncing": { ru: "Обновляется…", en: "Updating…", de: "Wird aktualisiert…", sr: "Ažurira se…", es: "Actualizando…" },
  "stats.stale": { ru: "Не удалось обновить — показаны сохранённые данные", en: "Couldn't update — showing saved data", de: "Aktualisierung fehlgeschlagen — gespeicherte Daten", sr: "Ažuriranje nije uspelo — prikazani su sačuvani podaci", es: "No se pudo actualizar — se muestran los datos guardados" },
  "stats.staleOffline": { ru: "Нет связи — показаны сохранённые данные", en: "No connection — showing saved data", de: "Keine Verbindung — gespeicherte Daten", sr: "Nema veze — prikazani su sačuvani podaci", es: "Sin conexión — se muestran los datos guardados" },
  "stats.loadFailed": { ru: "Не загрузилось: {msg}", en: "Didn't load: {msg}", de: "Nicht geladen: {msg}", sr: "Nije učitano: {msg}", es: "No se cargó: {msg}" },
  "stats.spent": { ru: "Траты", en: "Spending", de: "Ausgaben", sr: "Troškovi", es: "Gastos" },
  "stats.income": { ru: "Доходы", en: "Income", de: "Einnahmen", sr: "Prihodi", es: "Ingresos" },
  "cat.empty": { ru: "Операций нет", en: "No transactions", de: "Keine Buchungen", sr: "Nema transakcija", es: "Sin movimientos" },
  "cat.netPart": { ru: "Нет связи — показаны не все операции", en: "No connection — not all transactions are shown", de: "Keine Verbindung — nicht alle Buchungen angezeigt", sr: "Nema veze — nisu prikazane sve transakcije", es: "Sin conexión — no se muestran todos los movimientos" },
  "stats.balance": { ru: "Баланс", en: "Balance", de: "Saldo", sr: "Saldo", es: "Saldo" },
  "stats.noOps": { ru: "Операций за этот промежуток нет", en: "No transactions in this period", de: "Keine Buchungen in diesem Zeitraum", sr: "Nema transakcija u ovom periodu", es: "No hay movimientos en este periodo" },
  "stats.spentByCat": { ru: "Траты", en: "Spending", de: "Ausgaben", sr: "Troškovi", es: "Gastos" }, // коротко — в пару к «Доходам»

  "set.lang": { ru: "Язык", en: "Language", de: "Sprache", sr: "Jezik", es: "Idioma" },
  "set.bg": { ru: "Фон", en: "Background", de: "Hintergrund", sr: "Pozadina", es: "Fondo" },
  "bg.cats": { ru: "Котики", en: "Cats", de: "Katzen", sr: "Mačke", es: "Gatitos" },
  "bg.none": { ru: "Нет", en: "None", de: "Keiner", sr: "Bez", es: "Ninguno" },
  "set.haptics": { ru: "Виброотклик", en: "Haptic feedback", de: "Haptisches Feedback", sr: "Haptički odziv", es: "Respuesta háptica" },
  "set.sounds": { ru: "Звуки", en: "Sounds", de: "Töne", sr: "Zvuci", es: "Sonidos" },
  "set.langAuto": { ru: "Как в системе", en: "System", de: "System", sr: "Kao sistem", es: "Sistema" },
  "set.about": { ru: "О форме", en: "About", de: "Info", sr: "O aplikaciji", es: "Información" },
  "set.pageVer": { ru: "Версия страницы", en: "Page version", de: "Seitenversion", sr: "Verzija stranice", es: "Versión de la página" },
  "set.serverVer": { ru: "Версия сервера", en: "Server version", de: "Serverversion", sr: "Verzija servera", es: "Versión del servidor" },

  "diag.versions": { ru: "Версии: страница {p}, сервер {s}", en: "Versions: page {p}, server {s}", de: "Versionen: Seite {p}, Server {s}", sr: "Verzije: stranica {p}, server {s}", es: "Versiones: página {p}, servidor {s}" },
  "diag.sizes": { ru: "Размеры окна (для настройки формы)", en: "Window sizes (for tuning the form)", de: "Fenstergrößen (zur Anpassung des Formulars)", sr: "Veličine prozora (za podešavanje forme)", es: "Tamaños de ventana (para ajustar el formulario)" },
  "diag.bottom": { ru: "низ «Истории» {b} · запас под панель {r} · кнопки {h}", en: "“History” bottom {b} · bar reserve {r} · buttons {h}", de: "Unterkante „Verlauf“ {b} · Reserve für Leiste {r} · Schaltflächen {h}", sr: "dno „Istorije“ {b} · rezerva za traku {r} · dugmad {h}", es: "parte inferior de «Historial» {b} · reserva para la barra {r} · botones {h}" },
  "diag.compact": { ru: "компакт", en: "compact", de: "kompakt", sr: "kompaktno", es: "compacto" },
  "diag.fit": { ru: "подгонка {h} запас {l} под панель {r}", en: "fit {h} spare {l} bar reserve {r}", de: "Anpassung {h} Rest {l} Leiste {r}", sr: "podešavanje {h} višak {l} traka {r}", es: "ajuste {h} margen {l} barra {r}" },
  "diag.end": { ru: "конец", en: "end", de: "Ende", sr: "kraj", es: "fin" },
  "diag.log": { ru: "Журнал с момента открытия:", en: "Log since opening:", de: "Protokoll seit dem Öffnen:", sr: "Dnevnik od otvaranja:", es: "Registro desde la apertura:" },
  "diag.close": { ru: "Нажмите, чтобы закрыть", en: "Tap to close", de: "Zum Schließen tippen", sr: "Dodirnite za zatvaranje", es: "Toca para cerrar" },

  // ошибки связи и сервера; err.<код> — по коду, который присылает сервер (code в ответе)
  "err.openViaShortcut": { ru: "Откройте форму через шорткат «Бюджет»", en: "Open the form with the «Бюджет» shortcut", de: "Formular über den Kurzbefehl «Бюджет» öffnen", sr: "Otvorite formu prečicom «Бюджет»", es: "Abre el formulario con el atajo «Бюджет»" },
  "auth.tagline": { ru: "Учёт расходов", en: "Expense tracking", de: "Ausgaben im Blick", sr: "Evidencija troškova", es: "Control de gastos" },
  "err.noAccessSignIn": { ru: "Вход больше не действует", en: "Your sign-in is no longer valid", de: "Die Anmeldung ist nicht mehr gültig", sr: "Prijava više ne važi", es: "Tu sesión ya no es válida" },
  "err.not_allowed": { ru: "У этого аккаунта Google нет доступа", en: "This Google account has no access", de: "Dieses Google-Konto hat keinen Zugriff", sr: "Ovaj Google nalog nema pristup", es: "Esta cuenta de Google no tiene acceso" },
  "err.google_failed": { ru: "Не удалось войти — попробуйте ещё раз", en: "Couldn't sign in — try again", de: "Anmeldung fehlgeschlagen — erneut versuchen", sr: "Prijava nije uspela — pokušajte ponovo", es: "No se pudo iniciar sesión — inténtalo de nuevo" },
  "err.google_off": { ru: "Вход через Google на сервере не настроен", en: "Google sign-in isn't set up on the server", de: "Google-Anmeldung ist auf dem Server nicht eingerichtet", sr: "Prijava preko Google-a nije podešena na serveru", es: "El inicio de sesión con Google no está configurado en el servidor" },
  "auth.google": { ru: "Войти через Google", en: "Sign in with Google", de: "Mit Google anmelden", sr: "Prijavi se preko Google-a", es: "Iniciar sesión con Google" },
  "auth.signingIn": { ru: "Вход…", en: "Signing in…", de: "Anmeldung…", sr: "Prijava…", es: "Iniciando sesión…" },
  "auth.cancelled": { ru: "Вход отменён", en: "Sign-in cancelled", de: "Anmeldung abgebrochen", sr: "Prijava otkazana", es: "Inicio de sesión cancelado" },
  "auth.failed": { ru: "Не удалось войти — попробуйте ещё раз", en: "Couldn't sign in — try again", de: "Anmeldung fehlgeschlagen — erneut versuchen", sr: "Prijava nije uspela — pokušajte ponovo", es: "No se pudo iniciar sesión — inténtalo de nuevo" },
  "set.access": { ru: "Вход", en: "Signed in", de: "Angemeldet", sr: "Prijava", es: "Sesión" },
  "set.viaKey": { ru: "ключ шортката", en: "shortcut key", de: "Kurzbefehl-Schlüssel", sr: "ključ prečice", es: "clave del atajo" },
  "set.signOut": { ru: "Выйти", en: "Sign out", de: "Abmelden", sr: "Odjavi se", es: "Cerrar sesión" },
  "err.noAccess": { ru: "Нет доступа. Откройте форму через шорткат «Бюджет»", en: "No access. Open the form with the «Бюджет» shortcut", de: "Kein Zugriff. Formular über den Kurzbefehl «Бюджет» öffnen", sr: "Nema pristupa. Otvorite formu prečicom «Бюджет»", es: "Sin acceso. Abre el formulario con el atajo «Бюджет»" },
  "err.server": { ru: "Ошибка сервера", en: "Server error", de: "Serverfehler", sr: "Greška servera", es: "Error del servidor" },
  "err.httpPage": { ru: "Сервер ответил ошибкой{http} — попробуйте позже", en: "The server returned an error{http} — try again later", de: "Der Server hat einen Fehler gemeldet{http} — später erneut versuchen", sr: "Server je vratio grešku{http} — pokušajte kasnije", es: "El servidor devolvió un error{http} — inténtalo más tarde" },
  "err.timeout": { ru: "Сервер не ответил — попробуйте ещё раз", en: "The server didn't respond — try again", de: "Der Server antwortet nicht — erneut versuchen", sr: "Server ne odgovara — pokušajte ponovo", es: "El servidor no respondió — inténtalo de nuevo" },
  "err.network": { ru: "Нет связи с сервером", en: "Can't reach the server", de: "Keine Verbindung zum Server", sr: "Nema veze sa serverom", es: "Sin conexión con el servidor" },
  "err.not_found": { ru: "Операция не найдена или изменилась — обновите список", en: "Transaction not found or changed — refresh the list", de: "Buchung nicht gefunden oder geändert — Liste aktualisieren", sr: "Transakcija nije pronađena ili je izmenjena — osvežite listu", es: "Movimiento no encontrado o modificado — actualiza la lista" },
  "err.bad_amount": { ru: "Некорректная сумма", en: "Invalid amount", de: "Ungültiger Betrag", sr: "Neispravan iznos", es: "Importe no válido" },
  "err.unknown_currency": { ru: "Неизвестная валюта", en: "Unknown currency", de: "Unbekannte Währung", sr: "Nepoznata valuta", es: "Moneda desconocida" },
  "err.unknown_category": { ru: "Неизвестная категория", en: "Unknown category", de: "Unbekannte Kategorie", sr: "Nepoznata kategorija", es: "Categoría desconocida" },
  "err.busy": { ru: "Сервер занят — попробуйте ещё раз через минуту", en: "The server is busy — try again in a minute", de: "Server ausgelastet — in einer Minute erneut versuchen", sr: "Server je zauzet — pokušajte ponovo za minut", es: "El servidor está ocupado — inténtalo de nuevo en un minuto" },
  "err.server_failed": { ru: "Сервер не смог выполнить запрос — попробуйте ещё раз", en: "The server couldn't complete the request — try again", de: "Der Server konnte die Anfrage nicht ausführen — erneut versuchen", sr: "Server nije mogao da izvrši zahtev — pokušajte ponovo", es: "El servidor no pudo completar la solicitud — inténtalo de nuevo" },
  "err.bad_date": { ru: "Некорректная дата", en: "Invalid date", de: "Ungültiges Datum", sr: "Neispravan datum", es: "Fecha no válida" },
  "err.future_date": { ru: "Дата операции в будущем", en: "The date is in the future", de: "Das Datum liegt in der Zukunft", sr: "Datum je u budućnosti", es: "La fecha está en el futuro" },
  "err.no_rates": { ru: "Нет курсов валют — попробуйте позже", en: "No exchange rates — try again later", de: "Keine Wechselkurse — später erneut versuchen", sr: "Nema kurseva valuta — pokušajte kasnije", es: "No hay tipos de cambio — inténtalo más tarde" },
  "err.bad_request": { ru: "Некорректный запрос", en: "Invalid request", de: "Ungültige Anfrage", sr: "Neispravan zahtev", es: "Solicitud no válida" }
};

// перевод по ключу; params — подстановки {имя}
function t(key, params) {
  var e = I18N[key];
  var s = e ? (e[LANG] != null ? e[LANG] : e.en != null ? e.en : e.ru) : key;
  if (params) s = String(s).replace(/\{(\w+)\}/g, function (m, k) { return params[k] != null ? params[k] : m; });
  return s;
}
// с числом: форма слова по правилам языка (1 операция, 3 операции, 5 операций)
function tn(key, n, params) {
  var e = I18N[key], forms = e && (e[LANG] || e.en);
  var cat = "other";
  try { cat = new Intl.PluralRules(locale()).select(n); } catch (x) {}
  var s = forms ? (forms[cat] || forms.other || forms.many || forms.one) : key;
  var p = Object.assign({ n: n }, params || {});
  return s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; });
}
// английский порядковый: 1st, 2nd, 3rd, 20th

// текст ошибки от сервера на языке страницы: по коду, иначе как прислал сервер
function serverError(res) {
  if (!res) return "";
  // подробность после двоеточия («Неизвестная категория: rent») — тоже показываем: по ней видно, что именно не так
  var tail = /: (.+)$/.exec(String(res.error || ""));
  if (res.code && I18N["err." + res.code]) return t("err." + res.code) + (tail && res.code !== "bad_amount" ? ": " + tail[1] : "");
  return res.error || "";
}

// ---------- даты и числа по правилам языка ----------
function fmtParts(d, opts) {
  // без хвостовых «г.» и точек после года: «19 дек. 2026», а не «19 дек. 2026 г.»
  var parts;
  try { parts = new Intl.DateTimeFormat(locale(), opts).formatToParts(d); } catch (x) { return d.toLocaleDateString(); }
  var last = -1;
  parts.forEach(function (p, i) { if (p.type !== "literal") last = i; });
  return parts.slice(0, last + 1).map(function (p) { return p.value; }).join("");
}
function cap1(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
// «25 нояб.» / «25 Nov» / «25. Nov.»; withYear — с годом
function fmtDayMonth(d, withYear) { return fmtParts(d, withYear ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" }); }
// «25 ноября» / «25 November»
function fmtDayMonthLong(d, withYear) { return fmtParts(d, withYear ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long" }); }
// «Ноябрь 2026» / «November 2026»
function fmtMonthYear(d) { return cap1(fmtParts(d, { month: "long", year: "numeric" })); }
function fmtWeekday(d) { return cap1(fmtParts(d, { weekday: "long" })); }
// суммы операций: целые — без копеек, дробные — всегда с двумя знаками («−12,50», а не «−12,5»);
// минус — типографский «−», как на кнопке знака и в балансе Статистики
function fmtNum(n) {
  if (!isFinite(n)) return String(n);
  n = Number(n);
  var cents = Math.round(Math.abs(n) * 100) % 100 !== 0;
  return n.toLocaleString(locale(), { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 }).replace(/^-/, "−");
}

// ---------- статичный текст страницы: data-i18n — текст, data-i18n-aria — подпись для экранного диктора ----------
function applyStaticI18n() {
  document.documentElement.setAttribute("lang", LANG === "sr" ? "sr-Latn" : LANG);
  document.title = t("app.title");
  [].forEach.call(document.querySelectorAll("[data-i18n]"), function (n) { n.textContent = t(n.getAttribute("data-i18n")); });
  [].forEach.call(document.querySelectorAll("[data-i18n-aria]"), function (n) { n.setAttribute("aria-label", t(n.getAttribute("data-i18n-aria"))); });
  [].forEach.call(document.querySelectorAll("[data-i18n-ph]"), function (n) { n.setAttribute("placeholder", t(n.getAttribute("data-i18n-ph"))); });
}
